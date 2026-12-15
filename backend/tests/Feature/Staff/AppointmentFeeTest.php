<?php

namespace Tests\Feature\Staff;

use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\Offering;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class AppointmentFeeTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();

        $this->withHeaders(['Origin' => 'http://localhost:5173', 'Referer' => 'http://localhost:5173/staff/appointments']);
        $this->staff = User::factory()->role(UserRole::ParishStaff)->create();
    }

    private function book(string $time = '08:00'): Appointment
    {
        $reference = $this->postJson('/api/public/appointments', [
            'event_type' => 'Mass Intention',
            'full_name' => 'Maria Santos',
            'event_title' => 'Thanksgiving for the Santos Family',
            'venue_type' => 'Parish Church',
            'date' => CarbonImmutable::now('Asia/Manila')->addDays(3)->toDateString(),
            'time' => $time,
            'contact_number' => '09175550142',
            'intention_category' => 'Thanksgiving',
            'intention_details' => 'Santos family',
            'privacy_consent' => true,
        ])->assertCreated()->json('data.reference_number');

        return Appointment::where('reference_number', $reference)->sole();
    }

    private function setMassFee(float $amount): void
    {
        $this->actingAs($this->staff)->putJson('/api/secretary/fees', ['fees' => [['event_type' => 'Mass Intention', 'amount' => $amount]]])->assertOk();
    }

    /** @param  array<string, mixed>  $payment */
    private function pay(Appointment $a, array $payment): TestResponse
    {
        return $this->actingAs($this->staff)->postJson("/api/secretary/appointments/{$a->appointment_id}/payment", [
            'discount_amount' => 0, 'discount_reason' => null, 'amount_paid' => 0, 'official_receipt_no' => null, ...$payment,
        ]);
    }

    public function test_a_booking_takes_the_fee_in_force_when_it_is_made(): void
    {
        $this->getJson('/api/public/appointments/fees')->assertOk()->assertJsonPath('data.0', ['event_type' => 'Mass Intention', 'amount' => 0]);

        $this->setMassFee(500);
        $this->getJson('/api/public/appointments/fees')->assertJsonPath('data.0.amount', 500);
        $a = $this->book();

        // A later change applies to new bookings only.
        $this->setMassFee(800);
        $this->getJson("/api/public/appointments/{$a->reference_number}")
            ->assertOk()
            ->assertJsonPath('data.fee.assessed', 500)
            ->assertJsonPath('data.fee.status', 'Unpaid')
            ->assertJsonMissingPath('data.fee.discount_reason');
        $this->assertSame(800.0, (float) $this->book('09:30')->assessed_amount);
    }

    public function test_payments_are_recorded_once_in_offerings(): void
    {
        $this->setMassFee(500);
        $a = $this->book();

        $this->pay($a, ['amount_paid' => 200, 'official_receipt_no' => 'OR-98412'])
            ->assertOk()
            ->assertJsonPath('data.fee.status', 'Partially paid')
            ->assertJsonPath('data.fee.balance', 300);
        $this->pay($a, ['amount_paid' => 500, 'official_receipt_no' => 'OR-98412'])
            ->assertOk()
            ->assertJsonPath('data.fee.status', 'Paid');

        $line = Offering::query()->where('appointment_id', $a->appointment_id)->sole();
        $this->assertSame('500.00', $line->amount);
        $this->assertSame('Mass intention', $line->category);

        // Back to unpaid: the income line goes too.
        $this->pay($a, [])->assertOk()->assertJsonPath('data.fee.status', 'Unpaid');
        $this->assertDatabaseMissing('offerings', ['appointment_id' => $a->appointment_id]);
    }

    public function test_a_waiver_needs_a_reason_and_payments_need_a_receipt(): void
    {
        $this->setMassFee(500);
        $a = $this->book();

        $this->pay($a, ['discount_amount' => 500])->assertUnprocessable()->assertJsonPath('errors.discount_reason.0', 'Say why the fee is reduced or waived.');
        $this->pay($a, ['amount_paid' => '100.00'])->assertUnprocessable()->assertJsonValidationErrors('official_receipt_no');
        $this->pay($a, ['discount_amount' => 100, 'discount_reason' => 'Senior citizen', 'amount_paid' => 450, 'official_receipt_no' => 'OR-1'])
            ->assertUnprocessable()->assertJsonValidationErrors('amount_paid');
        $this->pay($a, ['discount_amount' => '0.00', 'amount_paid' => '0.00'])->assertOk();

        $this->pay($a, ['discount_amount' => 500, 'discount_reason' => 'Indigent family'])
            ->assertOk()
            ->assertJsonPath('data.fee.status', 'Waived')
            ->assertJsonPath('data.fee.discount_reason', 'Indigent family');
    }

    public function test_a_fee_line_in_offerings_is_changed_only_from_its_appointment(): void
    {
        $this->setMassFee(500);
        $a = $this->book();
        $this->pay($a, ['amount_paid' => 500, 'official_receipt_no' => 'OR-7'])->assertOk();
        $line = Offering::query()->where('appointment_id', $a->appointment_id)->sole();

        $this->deleteJson("/api/offerings/{$line->offering_id}")->assertConflict();
        $this->patchJson("/api/offerings/{$line->offering_id}", ['category' => 'Donation', 'amount' => 1, 'received_on' => $line->received_on->toDateString()])->assertConflict();
        $this->assertDatabaseHas('offerings', ['offering_id' => $line->offering_id, 'amount' => 500]);
    }

    public function test_a_verified_fee_line_needs_verifying_again_when_the_payment_changes(): void
    {
        $this->setMassFee(500);
        $a = $this->book();
        $this->pay($a, ['amount_paid' => 300, 'official_receipt_no' => 'OR-7'])->assertOk();
        $line = Offering::query()->where('appointment_id', $a->appointment_id)->sole();
        $this->actingAs(User::factory()->role(UserRole::ParishPriest)->create())->postJson("/api/offerings/{$line->offering_id}/verify")->assertOk();
        $this->assertDatabaseCount('offering_allocations', 8);

        $this->pay($a, ['amount_paid' => 500, 'official_receipt_no' => 'OR-7'])->assertOk();

        $this->assertNull($line->fresh()->verified_at);
        $this->assertDatabaseCount('offering_allocations', 0);
    }

    public function test_only_staff_set_fees(): void
    {
        $this->actingAs(User::factory()->role(UserRole::ParishPriest)->create())
            ->putJson('/api/secretary/fees', ['fees' => [['event_type' => 'Mass Intention', 'amount' => 1]]])->assertForbidden();
    }
}
