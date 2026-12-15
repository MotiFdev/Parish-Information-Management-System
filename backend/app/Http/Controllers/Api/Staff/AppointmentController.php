<?php

namespace App\Http\Controllers\Api\Staff;

use App\Enums\AppointmentStatus;
use App\Enums\UserRole;
use App\Enums\VenueType;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Notification;
use App\Models\Offering;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\ParishFinance;
use App\Services\StaffReports;
use App\Support\DisplayName;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use OpenApi\Attributes as OA;

/**
 * Appointments & Events for the parish office: every request with its venue,
 * requester, and details, and the decisions on them. Each decision notifies
 * the requester and is written to the audit log.
 */
class AppointmentController extends Controller
{
    /** Months of decided appointments sent before and after today; pending requests are always sent. */
    private const MONTHS_BACK = 6;

    private const MONTHS_AHEAD = 12;

    /** What present() reads. */
    private const RELATIONS = ['chapel.sona', 'chapel.president', 'assignedStaff.role', 'decidedBy.role'];

    public function __construct(private AuditLogger $audit) {}

    #[OA\Get(
        path: '/api/secretary/appointments',
        summary: 'Pending requests, plus decided appointments from 6 months back to 12 months ahead',
        tags: ['Staff'],
        responses: [new OA\Response(response: 200, description: 'Appointments')],
    )]
    public function index(): JsonResponse
    {
        $now = CarbonImmutable::now();

        $appointments = Appointment::query()
            ->with(self::RELATIONS)
            ->where(fn ($q) => $q->where('status', AppointmentStatus::Pending->value)
                ->orWhereBetween('scheduled_start', [$now->subMonths(self::MONTHS_BACK), $now->addMonths(self::MONTHS_AHEAD)]))
            ->orderBy('scheduled_start')
            ->get();

        return response()->json(['data' => $appointments->map($this->present(...))->values()]);
    }

    #[OA\Get(
        path: '/api/secretary/appointments/assignees',
        summary: 'Active priests and staff who can lead an appointment',
        tags: ['Staff'],
        responses: [new OA\Response(response: 200, description: 'user_id, name, and role for each')],
    )]
    public function assignees(): JsonResponse
    {
        $people = self::assignable()->with('role')->orderBy('first_name')->orderBy('last_name')->get()
            ->map(fn (User $u) => ['user_id' => $u->user_id, 'name' => DisplayName::of($u), 'role' => $u->roleType()?->value])
            // Priests first, as they lead most appointments.
            ->sortBy(fn ($p) => $p['role'] === UserRole::ParishPriest->value ? 0 : 1, SORT_REGULAR)
            ->values();

        return response()->json(['data' => $people]);
    }

    #[OA\Post(
        path: '/api/secretary/appointments/{appointment}/approve',
        summary: 'Approve a pending request at its requested time and assign who leads it',
        tags: ['Staff'],
        responses: [
            new OA\Response(response: 200, description: 'Approved; returns the appointment'),
            new OA\Response(response: 409, description: 'The request is no longer pending'),
            new OA\Response(response: 422, description: 'No valid assignee'),
        ],
    )]
    public function approve(Request $request, Appointment $appointment): JsonResponse
    {
        $data = $request->validate(['assigned_staff_id' => $this->assigneeRule()]);

        return $this->decide($request, $appointment, [AppointmentStatus::Pending], function (Appointment $a) use ($data, $request) {
            $a->fill(['status' => AppointmentStatus::Approved, 'assigned_staff_id' => $data['assigned_staff_id'], ...self::decidedBy($request)]);

            return ['APPOINTMENT_APPROVED', "Your appointment “{$a->event_title}” is confirmed for ".self::when($a).'.'];
        });
    }

    #[OA\Post(
        path: '/api/secretary/appointments/{appointment}/reject',
        summary: 'Reject a pending request with a reason the requester sees',
        tags: ['Staff'],
        responses: [
            new OA\Response(response: 200, description: 'Rejected; returns the appointment'),
            new OA\Response(response: 409, description: 'The request is no longer pending'),
            new OA\Response(response: 422, description: 'Missing or too short reason'),
        ],
    )]
    public function reject(Request $request, Appointment $appointment): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:8', 'max:1000']], [
            'reason.min' => 'Give a reason the requester will understand.',
        ]);

        return $this->decide($request, $appointment, [AppointmentStatus::Pending], function (Appointment $a) use ($data, $request) {
            $a->fill(['status' => AppointmentStatus::Rejected, 'staff_remarks' => trim($data['reason']), ...self::decidedBy($request)]);

            return ['APPOINTMENT_REJECTED', "Your appointment request “{$a->event_title}” was declined: ".trim($data['reason'])];
        });
    }

    #[OA\Post(
        path: '/api/secretary/appointments/{appointment}/reschedule',
        summary: 'Move a pending or approved appointment to a new date and time; it is approved at the new time',
        description: 'date is YYYY-MM-DD and time HH:MM, both in parish time.',
        tags: ['Staff'],
        responses: [
            new OA\Response(response: 200, description: 'Rescheduled; returns the appointment'),
            new OA\Response(response: 409, description: 'The appointment was rejected or cancelled'),
            new OA\Response(response: 422, description: 'Invalid or past date, missing message, or no valid assignee'),
        ],
    )]
    public function reschedule(Request $request, Appointment $appointment): JsonResponse
    {
        $today = CarbonImmutable::now(self::timezone())->toDateString();
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:'.$today],
            'time' => ['required', 'date_format:H:i', function (string $attribute, mixed $value, Closure $fail) use ($request) {
                $start = self::localStart((string) $request->input('date'), (string) $value);
                if ($start && $start->isPast()) {
                    $fail('Choose a time that hasn’t passed yet.');
                }
            }],
            'message' => ['required', 'string', 'min:8', 'max:1000'],
            'assigned_staff_id' => $this->assigneeRule(),
        ], [
            'date.after_or_equal' => 'Choose a date from today on.',
            'message.required' => 'Tell the requester why it moved.',
            'message.min' => 'Tell the requester why it moved.',
        ]);

        return $this->decide($request, $appointment, [AppointmentStatus::Pending, AppointmentStatus::Approved], function (Appointment $a) use ($data, $request) {
            $minutes = (int) $a->scheduled_start->diffInMinutes($a->scheduled_end) ?: (int) config('appointments.duration_minutes');
            $start = self::localStart($data['date'], $data['time'])->utc();
            $a->fill([
                'status' => AppointmentStatus::Approved,
                'scheduled_start' => $start,
                'scheduled_end' => $start->addMinutes($minutes),
                'assigned_staff_id' => $data['assigned_staff_id'],
                'staff_remarks' => trim($data['message']),
                ...self::decidedBy($request),
            ]);

            return ['APPOINTMENT_RESCHEDULED', "Your appointment “{$a->event_title}” was moved to ".self::when($a).': '.trim($data['message'])];
        });
    }

    #[OA\Post(
        path: '/api/secretary/appointments/{appointment}/assign',
        summary: 'Change the priest or staff member who leads an appointment',
        tags: ['Staff'],
        responses: [
            new OA\Response(response: 200, description: 'Saved; returns the appointment'),
            new OA\Response(response: 409, description: 'The appointment was rejected or cancelled'),
            new OA\Response(response: 422, description: 'No valid assignee'),
        ],
    )]
    public function assign(Request $request, Appointment $appointment): JsonResponse
    {
        $data = $request->validate(['assigned_staff_id' => $this->assigneeRule()]);

        return $this->decide($request, $appointment, [AppointmentStatus::Pending, AppointmentStatus::Approved], function (Appointment $a) use ($data) {
            $a->fill(['assigned_staff_id' => $data['assigned_staff_id']]);

            // Who leads it is internal; the requester isn't notified.
            return ['APPOINTMENT_ASSIGNED', null];
        });
    }

    #[OA\Post(
        path: '/api/secretary/appointments/{appointment}/requirements',
        summary: 'Mark which of the event type’s requirements the office has received',
        description: 'received lists requirement keys; the requester sees the rest as still needed.',
        tags: ['Staff'],
        responses: [
            new OA\Response(response: 200, description: 'Saved; returns the appointment'),
            new OA\Response(response: 409, description: 'The appointment was rejected or cancelled'),
            new OA\Response(response: 422, description: 'A key this event type doesn’t have'),
        ],
    )]
    public function requirements(Request $request, Appointment $appointment): JsonResponse
    {
        $data = $request->validate([
            'received' => ['present', 'array'],
            'received.*' => ['string', 'distinct', Rule::in(array_keys(Appointment::requirementsFor($appointment->event_type)))],
        ], ['received.*.in' => 'That isn’t one of this appointment’s requirements.']);

        return $this->decide($request, $appointment, [AppointmentStatus::Pending, AppointmentStatus::Approved], function (Appointment $a) use ($data) {
            // Kept in the configured order, so the audit log only shows a change when one was made.
            $a->requirements_received = array_values(array_intersect(array_keys(Appointment::requirementsFor($a->event_type)), $data['received'])) ?: null;

            // The requester sees the checklist by reference number; no notice is sent.
            return ['APPOINTMENT_REQUIREMENTS_UPDATED', null];
        });
    }

    #[OA\Post(
        path: '/api/secretary/appointments/{appointment}/payment',
        summary: 'Record the fee’s discount or waiver and what has been paid',
        description: 'amount_paid is the total paid so far. A paid amount is kept as one line in offerings, which follows every change here.',
        tags: ['Staff'],
        responses: [
            new OA\Response(response: 200, description: 'Saved; returns the appointment'),
            new OA\Response(response: 409, description: 'The appointment was rejected or cancelled'),
            new OA\Response(response: 422, description: 'Amounts that don’t add up, or a missing reason or receipt number'),
        ],
    )]
    public function payment(Request $request, Appointment $appointment): JsonResponse
    {
        $assessed = (float) $appointment->assessed_amount;
        $discount = min($assessed, max(0, (float) $request->input('discount_amount', 0)));
        $money = ['numeric', 'min:0', 'decimal:0,2'];
        $data = $request->validate([
            'discount_amount' => ['required', ...$money, 'max:'.$assessed],
            'discount_reason' => [Rule::requiredIf(fn () => (float) $request->input('discount_amount') > 0), 'nullable', 'string', 'max:255'],
            'amount_paid' => ['required', ...$money, 'max:'.round($assessed - $discount, 2)],
            'official_receipt_no' => [Rule::requiredIf(fn () => (float) $request->input('amount_paid') > 0), 'nullable', 'string', 'max:50'],
        ], [
            'discount_amount.max' => 'The discount can’t be more than the fee of ₱'.number_format($assessed, 2).'.',
            'discount_reason.required' => 'Say why the fee is reduced or waived.',
            'amount_paid.max' => 'That is more than the ₱'.number_format($assessed - $discount, 2).' to pay.',
            'official_receipt_no.required' => 'Enter the official receipt (OR) number.',
            '*.decimal' => 'Use at most two decimal places.',
        ]);

        return $this->decide($request, $appointment, [AppointmentStatus::Pending, AppointmentStatus::Approved], function (Appointment $a) use ($data, $request) {
            $discount = round((float) $data['discount_amount'], 2);
            $paid = round((float) $data['amount_paid'], 2);
            $a->fill([
                'discount_amount' => $discount,
                'discount_reason' => $discount > 0 ? trim((string) $data['discount_reason']) : null,
                'amount_paid' => $paid,
                'official_receipt_no' => $paid > 0 ? trim((string) $data['official_receipt_no']) : null,
            ]);
            $this->syncOffering($a, $paid, $request->user());

            return ['APPOINTMENT_PAYMENT_UPDATED', null];
        });
    }

    /**
     * Keeps the appointment's line in offerings equal to what has been paid, so income is entered once.
     */
    private function syncOffering(Appointment $a, float $paid, User $me): void
    {
        $line = Offering::query()->where('appointment_id', $a->appointment_id)->first();
        if ($paid <= 0) {
            $line?->delete();

            return;
        }

        $line ??= new Offering([
            'appointment_id' => $a->appointment_id,
            'received_on' => CarbonImmutable::now(StaffReports::timezone())->toDateString(),
            'recorded_by_user_id' => $me->user_id,
        ]);
        // A changed payment needs checking again, so a verified line goes back to unverified and leaves the funds.
        if ($line->exists && $line->isVerified() && round((float) $line->amount, 2) !== round($paid, 2)) {
            app(ParishFinance::class)->reopen($line);
        }
        $line->fill([
            'category' => $a->event_type === 'Mass Intention' ? 'Mass intention' : "{$a->event_type} fee",
            'description' => "{$a->reference_number} · {$a->requester_name} · OR {$a->official_receipt_no}",
            'amount' => $paid,
        ])->save();
    }

    /**
     * @return array{decided_by_user_id: string, decided_at: CarbonImmutable}
     */
    private static function decidedBy(Request $request): array
    {
        return ['decided_by_user_id' => $request->user()->user_id, 'decided_at' => CarbonImmutable::now()];
    }

    /**
     * Applies a change under a row lock, so two staff members can't decide the same request at once.
     *
     * @param  list<AppointmentStatus>  $allowed  statuses the change can start from
     * @param  Closure(Appointment): array{string, string|null}  $change  fills the model; returns the audit action and the requester's notice
     */
    private function decide(Request $request, Appointment $appointment, array $allowed, Closure $change): JsonResponse
    {
        $result = DB::transaction(function () use ($request, $appointment, $allowed, $change) {
            /** @var Appointment $a */
            $a = Appointment::query()->lockForUpdate()->findOrFail($appointment->getKey());
            if (! in_array($a->status, $allowed, true)) {
                return null;
            }

            $before = ['status' => $a->status->value, 'scheduled_start' => $a->scheduled_start->toIso8601String(), 'assigned_staff_id' => $a->assigned_staff_id];
            [$action, $notice] = $change($a);
            $changes = [];
            foreach (array_keys($a->getDirty()) as $field) {
                $changes[$field] = [self::plain($a->getOriginal($field)), self::plain($a->getAttribute($field))];
            }
            $a->save();

            // Bookings from the public site have no inbox; the requester sees the change by reference number.
            if ($notice && $a->requested_by_user_id !== null) {
                Notification::create(['user_id' => $a->requested_by_user_id, 'appointment_id' => $a->appointment_id, 'message' => $notice]);
            }
            $this->audit->log($action, 'appointments_and_events', $a->appointment_id, $request->user(), ['before' => $before, 'changes' => $changes]);

            return $a;
        });

        if (! $result) {
            return response()->json(['message' => 'Someone already updated this appointment. Reload to see where it stands.'], 409);
        }

        return response()->json(['data' => $this->present($result->load(self::RELATIONS))]);
    }

    /**
     * @return array<int, mixed>
     */
    private function assigneeRule(): array
    {
        return [
            'required', 'uuid',
            Rule::exists('users', 'user_id')->where(fn ($q) => $q->where('is_active', true)
                ->whereIn('role_id', DB::table('roles')->whereIn('role_name', [UserRole::ParishPriest->value, UserRole::ParishStaff->value])->pluck('role_id'))),
        ];
    }

    /**
     * @return Builder<User>
     */
    private static function assignable(): Builder
    {
        return User::query()->where('is_active', true)
            ->whereHas('role', fn ($q) => $q->whereIn('role_name', [UserRole::ParishPriest->value, UserRole::ParishStaff->value]));
    }

    /** A changed value as the audit log stores it. */
    private static function plain(mixed $value): mixed
    {
        return match (true) {
            $value instanceof \BackedEnum => $value->value,
            is_array($value) => $value,
            default => (string) $value,
        };
    }

    private static function localStart(string $date, string $time): ?CarbonImmutable
    {
        try {
            return CarbonImmutable::createFromFormat('Y-m-d H:i', "{$date} {$time}", self::timezone()) ?: null;
        } catch (\Throwable) {
            return null;
        }
    }

    private static function when(Appointment $a): string
    {
        return $a->scheduled_start->copy()->setTimezone(self::timezone())->format('l, F j, Y \a\t g:i A');
    }

    private static function timezone(): string
    {
        return (string) config('app.parish_timezone', 'Asia/Manila');
    }

    /**
     * @return array<string, mixed>
     */
    private function present(Appointment $a): array
    {
        $details = $a->event_details ?? [];
        $president = $a->chapel?->president;

        return [
            'appointment_id' => $a->appointment_id,
            'reference_number' => $a->reference_number,
            'event_type' => $a->event_type,
            'event_title' => $a->event_title,
            'status' => $a->status->value,
            'venue_type' => $a->venue_type->value,
            'sona_id' => $a->chapel?->sona_id ?? $a->sona_id,
            'sona_name' => $a->chapel?->sona?->name,
            'chapel_id' => $a->chapel_id,
            'chapel_name' => $a->chapel?->name,
            'chapel_president' => $a->venue_type === VenueType::Chapel && $president ? [
                'name' => $president->name,
                'contact_number' => $president->contact_number,
                'fb_account' => $president->fb_account,
            ] : null,
            'house_address' => $a->house_address,
            'scheduled_start' => $a->scheduled_start->toIso8601String(),
            'scheduled_end' => $a->scheduled_end->toIso8601String(),
            'requester' => [
                'name' => $a->requester_name,
                'contact_number' => $a->requester_contact,
                'email' => $a->requester_email,
            ],
            'intention_category' => $a->intention_category?->value,
            'intention_details' => $a->intention_details,
            'attendee_count' => $a->attendee_count,
            'notes' => $details['notes'] ?? null,
            'couple' => isset($details['groom_name']) ? [
                'groom_name' => $details['groom_name'],
                'groom_contact' => $details['groom_contact'] ?? null,
                'bride_name' => $details['bride_name'] ?? null,
                'bride_contact' => $details['bride_contact'] ?? null,
            ] : null,
            'assigned_staff_id' => $a->assigned_staff_id,
            'assigned_name' => DisplayName::of($a->assignedStaff),
            'staff_remarks' => $a->staff_remarks,
            'decided_by_name' => DisplayName::of($a->decidedBy),
            'decided_at' => $a->decided_at?->toIso8601String(),
            'requirements' => $a->requirementChecklist(),
            'preparation' => $a->preparation(),
            'fee' => [...$a->feeSummary(), 'discount_reason' => $a->discount_reason],
            'created_at' => $a->created_at?->toIso8601String(),
        ];
    }
}
