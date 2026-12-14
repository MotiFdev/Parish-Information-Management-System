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
     * Who approved, rejected, or rescheduled an appointment and when, and which
     * of its type's requirements the office has received, so a status shows its
     * details and not just a label.
     */
    public function up(): void
    {
        Schema::table('appointments_and_events', function (Blueprint $table) {
            $table->foreignUuid('decided_by_user_id')->nullable()->index()
                ->constrained('users', 'user_id')->nullOnDelete();
            $table->timestampTz('decided_at')->nullable();
            // Keys from config('appointments.requirements') for this event type.
            $table->jsonb('requirements_received')->nullable();
        });

        // Earlier decisions are in the audit log; take the latest one for each appointment.
        DB::statement("
            UPDATE appointments_and_events a
            SET decided_by_user_id = l.user_id, decided_at = l.timestamp
            FROM (
                SELECT DISTINCT ON (record_id_affected) record_id_affected, user_id, timestamp
                FROM audit_logs
                WHERE table_affected = 'appointments_and_events'
                  AND action IN ('APPOINTMENT_APPROVED', 'APPOINTMENT_REJECTED', 'APPOINTMENT_RESCHEDULED')
                ORDER BY record_id_affected, timestamp DESC
            ) l
            WHERE l.record_id_affected = a.appointment_id::text
              AND a.status IN ('Approved', 'Rejected')
        ");
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('appointments_and_events', function (Blueprint $table) {
            $table->dropForeign(['decided_by_user_id']);
            $table->dropColumn(['decided_by_user_id', 'decided_at', 'requirements_received']);
        });
    }
};
