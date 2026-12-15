<?php

namespace App\Models;

use Database\Factories\OfferingFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Money the parish received: one collection, offering, or fee, on one day.
 */
#[Table(key: 'offering_id')]
#[Fillable(['category', 'description', 'amount', 'received_on', 'recorded_by_user_id', 'appointment_id', 'request_id', 'verified_by_user_id', 'verified_at'])]
class Offering extends Model
{
    /** @use HasFactory<OfferingFactory> */
    use HasFactory, HasUuids;

    /** Suggested categories; people may type their own. */
    public const CATEGORIES = [
        'Sunday collection',
        'Mass intention',
        'Baptism stole fee',
        'Wedding stole fee',
        'Funeral stole fee',
        'Certificate fee',
        'Donation',
        'Special collection',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'received_on' => 'date',
            'verified_at' => 'datetime',
        ];
    }

    /**
     * The appointment whose fee this is; such lines change only from the appointment's payment.
     *
     * @return BelongsTo<Appointment, $this>
     */
    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class, 'appointment_id');
    }

    /**
     * The record request whose certificate fee this is; such lines change only from the request's payment.
     *
     * @return BelongsTo<RecordRequest, $this>
     */
    public function recordRequest(): BelongsTo
    {
        return $this->belongsTo(RecordRequest::class, 'request_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function verifiedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by_user_id');
    }

    /**
     * Each fund's share, fixed when the collection was verified; empty until then.
     *
     * @return HasMany<OfferingAllocation, $this>
     */
    public function allocations(): HasMany
    {
        return $this->hasMany(OfferingAllocation::class, 'offering_id');
    }

    public function isVerified(): bool
    {
        return $this->verified_at !== null;
    }
}
