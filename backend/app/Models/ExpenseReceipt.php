<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A receipt, invoice, or voucher scan kept with a disbursement, in private storage.
 */
#[Table(key: 'receipt_id')]
#[Fillable(['expense_id', 'file_name', 'file_path', 'file_type', 'file_size', 'uploaded_by_user_id'])]
class ExpenseReceipt extends Model
{
    use HasUuids;

    public const CREATED_AT = 'uploaded_at';

    public const UPDATED_AT = null;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['file_size' => 'integer'];
    }

    /**
     * @return BelongsTo<Expense, $this>
     */
    public function expense(): BelongsTo
    {
        return $this->belongsTo(Expense::class, 'expense_id');
    }
}
