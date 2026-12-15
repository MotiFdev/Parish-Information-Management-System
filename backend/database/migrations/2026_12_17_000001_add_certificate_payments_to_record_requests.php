<?php

use App\Models\ServiceFee;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * The certificate fee for each record type (kept in service_fees beside the
     * appointment fees), and on each record request the payment appointment the
     * office sets once the priest approves it: the fee, the day and hours to pay
     * at the parish office, and what was paid. A paid amount is also one line
     * in offerings.
     */
    public function up(): void
    {
        $now = now();
        DB::table('service_fees')->insertOrIgnore(array_map(
            fn (string $type) => ['event_type' => ServiceFee::certificateKey($type), 'amount' => 0, 'created_at' => $now, 'updated_at' => $now],
            array_keys(config('record_requests.forms')),
        ));

        Schema::table('record_requests', function (Blueprint $table) {
            $table->decimal('fee_amount', 10, 2)->nullable();
            $table->date('payment_date')->nullable();
            $table->time('payment_start')->nullable();
            $table->time('payment_end')->nullable();
            $table->timestampTz('payment_scheduled_at')->nullable();
            $table->decimal('amount_paid', 10, 2)->default(0);
            $table->string('official_receipt_no', 50)->nullable();
            $table->timestampTz('paid_at')->nullable();
        });
        DB::statement('ALTER TABLE record_requests ADD CONSTRAINT record_requests_payment_check
            CHECK (amount_paid >= 0 AND (fee_amount IS NULL OR (fee_amount >= 0 AND amount_paid <= fee_amount))
                AND (payment_start IS NULL OR payment_end IS NULL OR payment_start < payment_end))');

        Schema::table('offerings', function (Blueprint $table) {
            // Set for a certificate fee paid on a record request; one line per request.
            $table->foreignUuid('request_id')->nullable()->unique()
                ->constrained('record_requests', 'request_id')->nullOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('offerings', function (Blueprint $table) {
            $table->dropForeign(['request_id']);
            $table->dropColumn('request_id');
        });
        DB::statement('ALTER TABLE record_requests DROP CONSTRAINT IF EXISTS record_requests_payment_check');
        Schema::table('record_requests', function (Blueprint $table) {
            $table->dropColumn(['fee_amount', 'payment_date', 'payment_start', 'payment_end', 'payment_scheduled_at', 'amount_paid', 'official_receipt_no', 'paid_at']);
        });
        DB::table('service_fees')->whereIn('event_type', array_map(
            fn (string $type) => ServiceFee::certificateKey($type),
            array_keys(config('record_requests.forms')),
        ))->delete();
    }
};
