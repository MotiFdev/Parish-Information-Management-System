<?php

namespace App\Http\Controllers\Api;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Offering;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\ParishFinance;
use App\Services\StaffReports;
use App\Support\DisplayName;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

/**
 * Collection records: Sunday and special collections, Mass intentions, stole
 * and certificate fees, and donations. Staff and the parish priest both keep
 * them. A second person verifies each one, which fixes its split among the
 * funds; a verified collection is locked until the priest reopens it. Every
 * change is in the audit log.
 */
class OfferingController extends Controller
{
    public function __construct(private AuditLogger $audit, private ParishFinance $finance) {}

    #[OA\Get(
        path: '/api/offerings',
        summary: 'Offerings received in a month range (from, to as YYYY-MM), newest first',
        tags: ['Offerings'],
        responses: [new OA\Response(response: 200, description: 'data, total, and the category suggestions')],
    )]
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['required', 'date_format:Y-m'], 'to' => ['required', 'date_format:Y-m', 'after_or_equal:from']], [
            'to.after_or_equal' => 'The start month is after the end month.',
        ]);
        $tz = StaffReports::timezone();
        $start = CarbonImmutable::createFromFormat('!Y-m', $data['from'], $tz);
        $end = CarbonImmutable::createFromFormat('!Y-m', $data['to'], $tz)->addMonth();

        $rows = Offering::query()->with(['recordedBy', 'appointment', 'recordRequest', 'verifiedBy', 'allocations'])
            ->where('received_on', '>=', $start->toDateString())->where('received_on', '<', $end->toDateString())
            ->orderByDesc('received_on')->orderByDesc('created_at')
            ->get();

        /** @var User $me */
        $me = $request->user();

        return response()->json([
            'data' => $rows->map(fn (Offering $o) => $this->present($o, $me))->values(),
            'total' => (float) $rows->sum('amount'),
            'categories' => $this->categories(),
        ]);
    }

    #[OA\Post(path: '/api/offerings', summary: 'Record an offering or fee', tags: ['Offerings'], responses: [new OA\Response(response: 201, description: 'The new entry'), new OA\Response(response: 422, description: 'Invalid')])]
    public function store(Request $request): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        $offering = Offering::query()->create([...$this->validated($request), 'recorded_by_user_id' => $me->user_id]);

        $this->audit->log('OFFERING_RECORDED', 'offerings', $offering->offering_id, $me, $this->auditDetails($offering));

        return response()->json(['offering' => $this->present($offering->load('recordedBy'), $me), 'categories' => $this->categories()], 201);
    }

    #[OA\Patch(path: '/api/offerings/{offering}', summary: 'Edit an offering', tags: ['Offerings'], responses: [new OA\Response(response: 200, description: 'The entry'), new OA\Response(response: 422, description: 'Invalid')])]
    public function update(Request $request, Offering $offering): JsonResponse
    {
        if ($refused = $this->fromAppointment($offering) ?? $this->locked($offering)) {
            return $refused;
        }
        /** @var User $me */
        $me = $request->user();
        $before = $offering->only(['category', 'description', 'amount', 'received_on']);
        $offering->fill($this->validated($request));
        $changes = collect($offering->getDirty())->keys()->mapWithKeys(fn ($k) => [$k => [
            'field' => str_replace('_', ' ', $k),
            'from' => $this->auditValue($before[$k] ?? null),
            'to' => $this->auditValue($offering->{$k}),
        ]])->all();
        $offering->save();

        if ($changes) {
            $this->audit->log('OFFERING_UPDATED', 'offerings', $offering->offering_id, $me, [...$this->auditDetails($offering), 'changes' => $changes]);
        }

        return response()->json(['offering' => $this->present($offering->load(['recordedBy', 'appointment', 'recordRequest']), $me), 'categories' => $this->categories()]);
    }

    /** A fee paid on an appointment or a record request follows that payment, so it isn't edited here. */
    private function fromAppointment(Offering $offering): ?JsonResponse
    {
        if ($offering->request_id !== null) {
            $number = $offering->recordRequest()->value('request_number');

            return response()->json(['message' => "This is the certificate fee paid on request {$number}. Change it from that request’s payment in Record Requests."], 409);
        }
        if ($offering->appointment_id === null) {
            return null;
        }
        $reference = $offering->appointment()->value('reference_number');

        return response()->json(['message' => "This is the fee paid on appointment {$reference}. Change it from that appointment’s payment in Appointments & Events."], 409);
    }

    #[OA\Delete(path: '/api/offerings/{offering}', summary: 'Delete an offering entered by mistake', tags: ['Offerings'], responses: [new OA\Response(response: 204, description: 'Deleted')])]
    public function destroy(Request $request, Offering $offering): JsonResponse
    {
        if ($refused = $this->fromAppointment($offering) ?? $this->locked($offering)) {
            return $refused;
        }
        /** @var User $me */
        $me = $request->user();
        $details = $this->auditDetails($offering);
        $offering->delete();
        $this->audit->log('OFFERING_DELETED', 'offerings', $offering->offering_id, $me, $details);

        return response()->json(null, 204);
    }

    #[OA\Post(path: '/api/offerings/{offering}/verify', summary: 'Verify a collection; its split among the funds is fixed', tags: ['Offerings'], responses: [new OA\Response(response: 200, description: 'Verified'), new OA\Response(response: 409, description: 'Already verified, or recorded by the same person')])]
    public function verify(Request $request, Offering $offering): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        if ($offering->isVerified()) {
            return response()->json(['message' => 'This collection is already verified.'], 409);
        }
        if (! $this->mayVerify($offering, $me)) {
            return response()->json(['message' => 'Someone other than the person who recorded it has to verify this collection.'], 409);
        }
        $this->finance->verify($offering, $me);
        $this->audit->log('COLLECTION_VERIFIED', 'offerings', $offering->offering_id, $me, $this->auditDetails($offering));

        return response()->json(['offering' => $this->present($offering->load(['recordedBy', 'appointment', 'recordRequest', 'verifiedBy', 'allocations']), $me)]);
    }

    #[OA\Post(path: '/api/offerings/{offering}/reopen', summary: 'Parish priest only: undo a verification so the collection can be corrected', tags: ['Offerings'], responses: [new OA\Response(response: 200, description: 'Reopened'), new OA\Response(response: 403, description: 'Not the priest')])]
    public function reopen(Request $request, Offering $offering): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        abort_unless($me->hasRole(UserRole::ParishPriest), 403, 'Only the parish priest can reopen a verified collection.');
        if (! $offering->isVerified()) {
            return response()->json(['message' => 'This collection is not verified.'], 409);
        }
        $this->finance->reopen($offering);
        $this->audit->log('COLLECTION_REOPENED', 'offerings', $offering->offering_id, $me, $this->auditDetails($offering));

        return response()->json(['offering' => $this->present($offering->load(['recordedBy', 'appointment', 'recordRequest', 'verifiedBy', 'allocations']), $me)]);
    }

    /** A second pair of eyes: the person who recorded a collection can't verify it, except the parish priest. */
    private function mayVerify(Offering $offering, User $me): bool
    {
        return $offering->recorded_by_user_id !== $me->user_id || $me->hasRole(UserRole::ParishPriest);
    }

    private function locked(Offering $offering): ?JsonResponse
    {
        return $offering->isVerified()
            ? response()->json(['message' => 'This collection is verified, so it can’t be changed. The parish priest can reopen it to correct it.'], 409)
            : null;
    }

    /**
     * @return array{category: string, description: ?string, amount: string, received_on: string}
     */
    private function validated(Request $request): array
    {
        $today = CarbonImmutable::now(StaffReports::timezone())->toDateString();
        $data = $request->validate([
            'category' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:255'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:99999999.99', 'decimal:0,2'],
            'received_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.$today],
        ], [
            'category.required' => 'Say what the money is for, such as Sunday collection.',
            'amount.required' => 'Enter the amount in pesos.',
            'amount.min' => 'Enter an amount above zero.',
            'amount.decimal' => 'Use at most two decimal places.',
            'received_on.required' => 'Choose the day it was received.',
            'received_on.before_or_equal' => 'Choose today or an earlier day.',
        ]);

        return [
            'category' => trim($data['category']),
            'description' => filled($data['description'] ?? null) ? trim($data['description']) : null,
            'amount' => (string) $data['amount'],
            'received_on' => $data['received_on'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function present(Offering $o, User $me): array
    {
        return [
            'id' => $o->offering_id,
            'category' => $o->category,
            'description' => $o->description,
            'amount' => (float) $o->amount,
            'received_on' => $o->received_on->toDateString(),
            'recorded_by' => DisplayName::of($o->recordedBy),
            'recorded_at' => $o->created_at?->toIso8601String(),
            // Set for a fee paid on an appointment; such lines are read-only here.
            'appointment_reference' => $o->appointment?->reference_number,
            // Set for a certificate fee paid on a record request; also read-only here.
            'request_reference' => $o->recordRequest?->request_number,
            'verified_by' => $o->isVerified() ? DisplayName::of($o->verifiedBy) : null,
            'verified_at' => $o->verified_at?->toIso8601String(),
            'can_verify' => ! $o->isVerified() && $this->mayVerify($o, $me),
            'can_reopen' => $o->isVerified() && $me->hasRole(UserRole::ParishPriest),
            // Fixed once verified; until then, what the current percentages would give.
            'breakdown' => $this->finance->breakdown($o),
        ];
    }

    /**
     * The suggested categories, then any others people have typed, so the list matches what is in use.
     *
     * @return list<string>
     */
    private function categories(): array
    {
        $used = Offering::query()->distinct()->orderBy('category')->pluck('category')->all();

        return array_values(array_unique([...Offering::CATEGORIES, ...$used]));
    }

    /**
     * @return array<string, string>
     */
    private function auditDetails(Offering $o): array
    {
        return [
            'subject' => "{$o->category}, {$o->received_on->format('M j, Y')}",
            'note' => '₱'.number_format((float) $o->amount, 2),
        ];
    }

    private function auditValue(mixed $v): string
    {
        return $v instanceof \DateTimeInterface ? $v->format('Y-m-d') : (string) ($v ?? '');
    }
}
