<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A family living under one roof, numbered HH-0001 and up by the database.
 * Members are parishioners whose household_id points here; the head is one of them.
 */
#[Table(key: 'household_id')]
#[Fillable(['head_parishioner_id', 'address_street', 'address_barangay', 'address_city', 'chapel_id'])]
class Household extends Model
{
    /** What a member is to the household head. */
    public const RELATIONSHIPS = ['Head', 'Spouse', 'Child', 'Parent', 'Relative', 'Other'];

    /**
     * @return BelongsTo<Parishioner, $this>
     */
    public function head(): BelongsTo
    {
        return $this->belongsTo(Parishioner::class, 'head_parishioner_id');
    }

    /**
     * @return BelongsTo<Chapel, $this>
     */
    public function chapel(): BelongsTo
    {
        return $this->belongsTo(Chapel::class, 'chapel_id');
    }

    /**
     * @return HasMany<Parishioner, $this>
     */
    public function members(): HasMany
    {
        return $this->hasMany(Parishioner::class, 'household_id');
    }
}
