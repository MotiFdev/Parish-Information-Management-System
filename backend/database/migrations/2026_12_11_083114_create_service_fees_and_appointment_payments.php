<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * The parish fee (arancel) for each appointment type, and on each
     * appointment the fee assessed when it was booked, any discount or waiver,
     * and what has been paid. A paid amount is also one line in offerings.
     */
    public function up(): void
    {
        Schema::create('service_fees', function (Blueprint $table) {
            $table->id('service_fee_id');
            $table->string('event_type', 100)->unique();
            $table->decimal('amount', 10, 2)->default(0);
            $table->foreignUuid('updated_by_user_id')->nullable()->constrained('users', 'user_id')->nullOnDelete();
            $table->timestampsTz();
        });
        DB::statement('ALTER TABLE service_fees ADD CONSTRAINT service_fees_amount_check CHECK (amount >= 0)');

        // Every bookable type starts at zero until the parish office enters its fee.
        $now = now();
        DB::table('service_fees')->insert(array_map(
            fn (string $type) => ['event_type' => $type, 'amount' => 0, 'created_at' => $now, 'updated_at' => $now],
            config('appointments.event_types'),
        ));

        Schema::table('appointments_and_events', function (Blueprint $table) {
            $table->decimal('assessed_amount', 10, 2)->default(0);
            $table->decimal('discount_amount', 10, 2)->default(0);
            $table->string('discount_reason', 255)->nullable();
            $table->decimal('amount_paid', 10, 2)->default(0);
            $table->string('official_receipt_no', 50)->nullable();
        });
        DB::statement('ALTER TABLE appointments_and_events ADD CONSTRAINT appointments_and_events_fee_check
            CHECK (assessed_amount >= 0 AND discount_amount >= 0 AND discount_amount <= assessed_amount
                AND amount_paid >= 0 AND amount_paid <= assessed_amount - discount_amount)');

        Schema::table('offerings', function (Blueprint $table) {
            // Set for a fee paid on an appointment; one line per appointment.
            $table->foreignUuid('appointment_id')->nullable()->unique()
                ->constrained('appointments_and_events', 'appointment_id')->nullOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('offerings', function (Blueprint $table) {
            $table->dropForeign(['appointment_id']);
            $table->dropColumn('appointment_id');
        });
        DB::statement('ALTER TABLE appointments_and_events DROP CONSTRAINT IF EXISTS appointments_and_events_fee_check');
        Schema::table('appointments_and_events', function (Blueprint $table) {
            $table->dropColumn(['assessed_amount', 'discount_amount', 'discount_reason', 'amount_paid', 'official_receipt_no']);
        });
        Schema::dropIfExists('service_fees');
    }
};
