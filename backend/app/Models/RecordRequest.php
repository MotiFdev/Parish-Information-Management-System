<?php

namespace App\Models;

use App\Enums\RecordRequestStatus;
use App\Enums\RecordRequestType;
use App\Enums\RelationshipToSubject;
use App\Support\ReferenceNumber;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Table(key: 'request_id')]
#[Fillable([
    'requested_by_user_id',
    'record_type_id',
    'request_type',
    'relationship_to_subject',
    'client_full_name',
    'client_contact_number',
    'client_email',
    'client_address',
    'parish',
    'purpose',
    'subject_details',
    'record_id',
    'privacy_consent',
    'status',
    'verified_by_staff_id',
    'approved_by_priest_id',
    'remarks',
    'handled_by_staff_id',
    'register_book',
    'register_page',
    'register_line',
    'started_at',
    'sent_to_priest_at',
    'decided_at',
    'ready_at',
    'completed_at',
    'fee_amount',
    'payment_date',
    'payment_start',
    'payment_end',
    'payment_scheduled_at',
    'amount_paid',
    'official_receipt_no',
    'paid_at',
])]
class RecordRequest extends Model
{
    use HasUuids;

    public const CREATED_AT = 'requested_at';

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
        static::creating(function (RecordRequest $request) {
            $request->request_number ??= self::newRequestNumber();
        });
    }

    /**
     * The reference the requester tracks the request with, e.g. RR-7K3M-9QX2.
     */
    public static function newRequestNumber(): string
    {
        do {
            $number = ReferenceNumber::generate(ReferenceNumber::RECORD_REQUEST);
        } while (self::query()->where('request_number', $number)->exists());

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
            'request_type' => RecordRequestType::class,
            'relationship_to_subject' => RelationshipToSubject::class,
            'subject_details' => 'array',
            'privacy_consent' => 'boolean',
            'status' => RecordRequestStatus::class,
            'started_at' => 'datetime',
            'sent_to_priest_at' => 'datetime',
            'decided_at' => 'datetime',
            'ready_at' => 'datetime',
            'completed_at' => 'datetime',
            'requested_at' => 'datetime',
            'details_returned_at' => 'datetime',
            'details_updated_at' => 'datetime',
            'fee_amount' => 'decimal:2',
            'payment_date' => 'date',
            'payment_scheduled_at' => 'datetime',
            'amount_paid' => 'decimal:2',
            'paid_at' => 'datetime',
        ];
    }

    /**
     * The parishioner account that sent it, for requests made before
     * parishioners stopped signing in. Null for requests from the public site.
     *
     * @return BelongsTo<User, $this>
     */
    public function requestedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by_user_id');
    }

    /**
     * Baptism, Confirmation, Marriage, or Burial.
     *
     * @return BelongsTo<SacramentType, $this>
     */
    public function recordType(): BelongsTo
    {
        return $this->belongsTo(SacramentType::class, 'record_type_id');
    }

    /**
     * The register entry found or created for this request.
     *
     * @return BelongsTo<SacramentalRecord, $this>
     */
    public function record(): BelongsTo
    {
        return $this->belongsTo(SacramentalRecord::class, 'record_id');
    }

    /**
     * The register entry a New Registration request produced.
     *
     * @return HasOne<SacramentalRecord, $this>
     */
    public function createdRecord(): HasOne
    {
        return $this->hasOne(SacramentalRecord::class, 'source_request_id');
    }

    /**
     * The staff member who started checking the request.
     *
     * @return BelongsTo<User, $this>
     */
    public function handledByStaff(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by_staff_id');
    }

    /**
     * Remarks and additional requirements, oldest first.
     *
     * @return HasMany<RecordRequestRemark, $this>
     */
    public function remarkThread(): HasMany
    {
        return $this->hasMany(RecordRequestRemark::class, 'request_id')->orderBy('created_at');
    }

    /** True once staff marked it verified and sent it to the priest. */
    public function isWithPriest(): bool
    {
        return $this->status === RecordRequestStatus::UnderVerification && $this->sent_to_priest_at !== null;
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function verifiedByStaff(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by_staff_id');
    }

    /**
     * The priest who signed or rejected the request.
     *
     * @return BelongsTo<User, $this>
     */
    public function approvedByPriest(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by_priest_id');
    }

    /**
     * @return HasMany<RequestDocument, $this>
     */
    public function requestDocuments(): HasMany
    {
        return $this->hasMany(RequestDocument::class, 'request_id');
    }

    /**
     * @return HasMany<Notification, $this>
     */
    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class, 'request_id');
    }

    /** The fee set with the payment appointment, or today's certificate fee before one is set. */
    public function certificateFee(): float
    {
        if ($this->fee_amount !== null) {
            return (float) $this->fee_amount;
        }

        return (float) ServiceFee::forCertificate((string) $this->recordType?->name);
    }

    /** No fee, Paid, Partially paid, or Unpaid. */
    public function paymentStatus(): string
    {
        $fee = round($this->certificateFee(), 2);
        $paid = round((float) $this->amount_paid, 2);

        return match (true) {
            $fee <= 0 => 'No fee',
            $paid >= $fee => 'Paid',
            $paid > 0 => 'Partially paid',
            default => 'Unpaid',
        };
    }

    /** True when a fee is set and not all of it is paid yet. */
    public function owesFee(): bool
    {
        return in_array($this->paymentStatus(), ['Unpaid', 'Partially paid'], true);
    }

    /**
     * The certificate fee and its payment appointment, as both the office and the requester see them.
     *
     * @return array{fee: array{assessed: float, discount: float, payable: float, paid: float, balance: float, status: string, official_receipt_no: ?string}, fee_set: bool, schedule: array{date: string, start: string, end: string}|null, scheduled_at: ?string, paid_at: ?string}
     */
    public function paymentSummary(): array
    {
        $fee = round($this->certificateFee(), 2);
        $paid = round((float) $this->amount_paid, 2);
        $time = fn (?string $t) => $t === null ? null : substr($t, 0, 5);

        return [
            'fee' => [
                'assessed' => $fee,
                'discount' => 0.0,
                'payable' => $fee,
                'paid' => $paid,
                'balance' => max(0, round($fee - $paid, 2)),
                'status' => $this->paymentStatus(),
                'official_receipt_no' => $this->official_receipt_no,
            ],
            // False while the fee shown is only today's rate, before the office sets the payment appointment.
            'fee_set' => $this->fee_amount !== null,
            'schedule' => $this->payment_date ? [
                'date' => $this->payment_date->toDateString(),
                'start' => (string) $time($this->payment_start),
                'end' => (string) $time($this->payment_end),
            ] : null,
            'scheduled_at' => $this->payment_scheduled_at?->toIso8601String(),
            'paid_at' => $this->paid_at?->toIso8601String(),
        ];
    }

    /**
     * The offerings line for the certificate fee paid on it, if any.
     *
     * @return HasOne<Offering, $this>
     */
    public function feeOffering(): HasOne
    {
        return $this->hasOne(Offering::class, 'request_id');
    }
}
