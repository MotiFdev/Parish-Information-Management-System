<?php

namespace App\Models;

use App\Enums\AppointmentStatus;
use App\Enums\IntentionCategory;
use App\Enums\VenueType;
use App\Support\ReferenceNumber;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Table(name: 'appointments_and_events', key: 'appointment_id')]
#[Fillable([
    'requested_by_user_id',
    'event_type',
    'event_title',
    'scheduled_start',
    'scheduled_end',
    'status',
    'assigned_staff_id',
    'venue_type',
    'sona_id',
    'chapel_id',
    'house_address',
    'requester_name',
    'requester_contact',
    'requester_email',
    'intention_category',
    'intention_details',
    'attendee_count',
    'event_details',
    'privacy_consent',
    'staff_remarks',
    'decided_by_user_id',
    'decided_at',
    'requirements_received',
    'assessed_amount',
    'discount_amount',
    'discount_reason',
    'amount_paid',
    'official_receipt_no',
])]
class Appointment extends Model
{
    use HasUuids;

    public const UPDATED_AT = null;

    /**
     * Mirrors the column default so a new, unsaved model reads as Pending.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'Pending',
    ];

    protected static function booted(): void
    {
        static::creating(function (Appointment $appointment) {
            $appointment->reference_number ??= self::newReferenceNumber();
        });
    }

    /**
     * The reference the requester tracks the appointment with, e.g. AP-7K3M-9QX2.
     */
    public static function newReferenceNumber(): string
    {
        do {
            $number = ReferenceNumber::generate(ReferenceNumber::APPOINTMENT);
        } while (self::query()->where('reference_number', $number)->exists());

        return $number;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'scheduled_start' => 'datetime',
            'scheduled_end' => 'datetime',
            'status' => AppointmentStatus::class,
            'venue_type' => VenueType::class,
            'intention_category' => IntentionCategory::class,
            'attendee_count' => 'integer',
            'event_details' => 'array',
            'privacy_consent' => 'boolean',
            'decided_at' => 'datetime',
            'requirements_received' => 'array',
            'assessed_amount' => 'decimal:2',
            'discount_amount' => 'decimal:2',
            'amount_paid' => 'decimal:2',
        ];
    }

    /**
     * The parishioner account that booked it, for bookings made before
     * parishioners stopped signing in. Null for bookings from the public site.
     *
     * @return BelongsTo<User, $this>
     */
    public function requestedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by_user_id');
    }

    /**
     * The staff member or priest handling the appointment.
     *
     * @return BelongsTo<User, $this>
     */
    public function assignedStaff(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_staff_id');
    }

    /**
     * Who last approved, rejected, or rescheduled it.
     *
     * @return BelongsTo<User, $this>
     */
    public function decidedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'decided_by_user_id');
    }

    /**
     * What this event type needs before the appointment, each marked received or not.
     *
     * @return list<array{key: string, label: string, received: bool}>
     */
    public function requirementChecklist(): array
    {
        $received = $this->requirements_received ?? [];

        return collect(self::requirementsFor($this->event_type))
            ->map(fn (string $label, string $key) => ['key' => $key, 'label' => $label, 'received' => in_array($key, $received, true)])
            ->values()->all();
    }

    /**
     * @return array<string, string> key => label
     */
    public static function requirementsFor(string $eventType): array
    {
        return config("appointments.requirements.{$eventType}", []);
    }

    /**
     * Reminders for the requester once it is approved.
     *
     * @return list<string>
     */
    public function preparation(): array
    {
        return array_values(config("appointments.preparation.{$this->event_type}", []));
    }

    /** What is left to pay after any discount or waiver. */
    public function payableAmount(): float
    {
        return round((float) $this->assessed_amount - (float) $this->discount_amount, 2);
    }

    /** No fee, Waived, Paid, Partially paid, or Unpaid. */
    public function paymentStatus(): string
    {
        $payable = $this->payableAmount();
        $paid = round((float) $this->amount_paid, 2);

        return match (true) {
            (float) $this->assessed_amount <= 0 => 'No fee',
            $payable <= 0 => 'Waived',
            $paid >= $payable => 'Paid',
            $paid > 0 => 'Partially paid',
            default => 'Unpaid',
        };
    }

    /**
     * The fee as both the office and the requester see it.
     *
     * @return array{assessed: float, discount: float, payable: float, paid: float, balance: float, status: string, official_receipt_no: ?string}
     */
    public function feeSummary(): array
    {
        return [
            'assessed' => (float) $this->assessed_amount,
            'discount' => (float) $this->discount_amount,
            'payable' => $this->payableAmount(),
            'paid' => (float) $this->amount_paid,
            'balance' => max(0, round($this->payableAmount() - (float) $this->amount_paid, 2)),
            'status' => $this->paymentStatus(),
            'official_receipt_no' => $this->official_receipt_no,
        ];
    }

    /**
     * The offerings line for the fee paid on it, if any.
     *
     * @return HasOne<Offering, $this>
     */
    public function feeOffering(): HasOne
    {
        return $this->hasOne(Offering::class, 'appointment_id');
    }

    /**
     * @return BelongsTo<Sona, $this>
     */
    public function sona(): BelongsTo
    {
        return $this->belongsTo(Sona::class, 'sona_id');
    }

    /**
     * The chapel venue, or the nearest chapel tagged for a Home venue.
     *
     * @return BelongsTo<Chapel, $this>
     */
    public function chapel(): BelongsTo
    {
        return $this->belongsTo(Chapel::class, 'chapel_id');
    }

    /**
     * @return HasMany<Notification, $this>
     */
    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class, 'appointment_id');
    }
}
