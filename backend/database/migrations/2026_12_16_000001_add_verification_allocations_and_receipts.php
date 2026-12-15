<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Financial Management:
 * - a collection is verified by a second person, and its split among the funds
 *   is fixed at that moment (offering_allocations), so changing the percentages
 *   later never rewrites past figures;
 * - a disbursement names who authorized it and keeps its receipts.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('offerings', function (Blueprint $table) {
            $table->foreignUuid('verified_by_user_id')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestampTz('verified_at')->nullable()->index();
        });

        Schema::create('offering_allocations', function (Blueprint $table) {
            $table->uuid('allocation_id')->primary()->default(DB::raw('gen_random_uuid()'));
            $table->foreignUuid('offering_id')->constrained('offerings', 'offering_id')->cascadeOnDelete();
            $table->string('fund_key', 40)->index();
            $table->string('fund_name', 80);
            $table->decimal('percent', 5, 2);
            $table->decimal('amount', 12, 2);
            $table->unique(['offering_id', 'fund_key']);
        });

        Schema::table('expenses', function (Blueprint $table) {
            $table->string('approved_by', 120)->nullable();
        });

        Schema::create('expense_receipts', function (Blueprint $table) {
            $table->uuid('receipt_id')->primary()->default(DB::raw('gen_random_uuid()'));
            $table->foreignUuid('expense_id')->constrained('expenses', 'expense_id')->cascadeOnDelete();
            $table->string('file_name', 255);
            $table->string('file_path', 500);
            $table->string('file_type', 100);
            $table->unsignedInteger('file_size');
            $table->foreignUuid('uploaded_by_user_id')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestampTz('uploaded_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expense_receipts');
        Schema::table('expenses', fn (Blueprint $table) => $table->dropColumn('approved_by'));
        Schema::dropIfExists('offering_allocations');
        Schema::table('offerings', function (Blueprint $table) {
            $table->dropConstrainedForeignId('verified_by_user_id');
            $table->dropColumn('verified_at');
        });
    }
};
