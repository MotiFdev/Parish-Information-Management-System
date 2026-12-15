<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Money the parish spent, charged to one fund of the collection allocation
 * (Settings > Fund allocation). fund_name keeps the fund's name at the time,
 * so an entry still reads correctly after that fund is renamed or removed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('expenses', function (Blueprint $table) {
            $table->uuid('expense_id')->primary()->default(DB::raw('gen_random_uuid()'));
            $table->string('fund_key', 40)->index();
            $table->string('fund_name', 80);
            $table->string('description', 255);
            $table->string('payee', 120)->nullable();
            $table->string('reference_no', 60)->nullable();
            $table->decimal('amount', 12, 2);
            $table->date('spent_on')->index();
            $table->foreignUuid('recorded_by_user_id')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestampsTz();
        });
        DB::statement('ALTER TABLE expenses ADD CONSTRAINT expenses_amount_positive CHECK (amount > 0)');
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
    }
};
