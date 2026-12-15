<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Money the parish spent on one day, charged to one fund of the collection allocation.
 */
#[Table(key: 'expense_id')]
#[Fillable(['fund_key', 'fund_name', 'description', 'payee', 'reference_no', 'amount', 'spent_on', 'recorded_by_user_id', 'approved_by'])]
class Expense extends Model
{
    use HasUuids;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'spent_on' => 'date',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }

    /**
     * @return HasMany<ExpenseReceipt, $this>
     */
    public function receipts(): HasMany
    {
        return $this->hasMany(ExpenseReceipt::class, 'expense_id')->orderBy('uploaded_at');
    }
}
