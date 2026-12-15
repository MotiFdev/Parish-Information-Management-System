<?php

namespace Tests\Feature\Staff;

use App\Enums\RecordRequestStatus;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\Offering;
use App\Models\RecordRequest;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CertificatePaymentTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
        $this->withHeaders(['Origin' => 'http://localhost:5173', 'Referer' => 'http://localhost:5173/staff/requests']);
        $this->staff = User::factory()->role(UserRole::ParishStaff)->create();
    }

    private function approvedRequest(): RecordRequest
    {
        $number = $this->post('/api/public/record-requests', [
            'record_type' => 'Baptism',
            'request_type' => 'Certificate Request',
            'full_name' => 'Kathryn Bernardo',
            'relationship' => 'Self',
            'contact_number' => '0917 555 0142',
            'email' => 'kathryn@example.com',
            'address' => 'Purok 3, San Isidro',
            'parish' => 'Sacred Heart of Jesus Parish',
            'purpose' => 'Personal copy',
            'details' => [
                'fullName' => 'Kathryn Bernardo', 'birthDate' => '1996-03-26', 'baptismDate' => '2000-01-15',
                'baptismChurch' => 'Sacred Heart Parish', 'father' => 'Teodoro Bernardo', 'mother' => 'Luzviminda Bernardo',
            ],
            'documents' => ['birthCert' => UploadedFile::fake()->create('birth.pdf', 300, 'application/pdf')],
            'privacy_consent' => '1',
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request_number');

        $r = RecordRequest::where('request_number', $number)->sole();
        $priest = User::factory()->role(UserRole::ParishPriest)->create();
        $r->forceFill(['status' => RecordRequestStatus::Approved, 'verified_by_staff_id' => $this->staff->user_id, 'approved_by_priest_id' => $priest->user_id, 'decided_at' => now()])->save();

        return $r;
    }

    private function setCertificateFee(float $amount): void
    {
        $this->actingAs($this->staff)->putJson('/api/secretary/fees', ['fees' => [['event_type' => 'Baptism certificate', 'amount' => $amount]]])->assertOk();
    }

    public function test_the_office_sets_certificate_fees_beside_appointment_fees(): void
    {
        $this->setCertificateFee(100);

        $this->getJson('/api/secretary/fees')->assertOk()
            ->assertJsonFragment(['event_type' => 'Baptism certificate', 'amount' => 100, 'group' => 'certificate'])
            ->assertJsonFragment(['event_type' => 'Mass Intention', 'amount' => 0, 'group' => 'appointment']);
        // The booking form's public list stays appointments only.
        $this->getJson('/api/public/appointments/fees')->assertOk()->assertJsonMissing(['event_type' => 'Baptism certificate']);
    }

    public function test_the_requester_sees_the_payment_appointment_and_pays_before_release(): void
    {
        $this->setCertificateFee(100);
        $r = $this->approvedRequest();
        $base = "/api/secretary/record-requests/{$r->request_id}";
        $day = CarbonImmutable::now('Asia/Manila')->addDays(2)->toDateString();

        // Before the office sets it, the requester sees today's fee, not yet fixed.
        $this->getJson("/api/public/record-requests/{$r->request_number}")->assertOk()
            ->assertJsonPath('data.payment.fee.payable', 100)
            ->assertJsonPath('data.payment.fee_set', false);

        // Recording a payment needs the appointment first.
        $this->actingAs($this->staff)->postJson("{$base}/payment", ['amount_paid' => 100, 'official_receipt_no' => 'OR-1'])->assertConflict();
        $this->postJson("{$base}/payment-schedule", ['fee' => 100, 'date' => CarbonImmutable::now('Asia/Manila')->subDay()->toDateString(), 'start' => '11:00', 'end' => '09:00'])
            ->assertUnprocessable()->assertJsonValidationErrors(['date', 'end']);
        $this->postJson("{$base}/payment-schedule", ['fee' => 100, 'date' => $day, 'start' => '09:00', 'end' => '11:00'])->assertOk()
            ->assertJsonPath('data.payment.schedule', ['date' => $day, 'start' => '09:00', 'end' => '11:00']);

        $this->getJson("/api/public/record-requests/{$r->request_number}")->assertOk()
            ->assertJsonPath('data.payment.fee_set', true)
            ->assertJsonPath('data.payment.fee.status', 'Unpaid')
            ->assertJsonPath('data.payment.schedule.start', '09:00');

        // Not released while the fee is owed.
        $this->postJson("{$base}/ready")->assertOk();
        $this->postJson("{$base}/complete")->assertUnprocessable()->assertJsonValidationErrors(['payment']);

        $this->postJson("{$base}/payment", ['amount_paid' => 150, 'official_receipt_no' => 'OR-1'])->assertUnprocessable()->assertJsonValidationErrors(['amount_paid']);
        $this->postJson("{$base}/payment", ['amount_paid' => 100])->assertUnprocessable()->assertJsonValidationErrors(['official_receipt_no']);
        $this->postJson("{$base}/payment", ['amount_paid' => 100, 'official_receipt_no' => 'OR 98412'])->assertOk()
            ->assertJsonPath('data.payment.fee.status', 'Paid')
            ->assertJsonPath('data.payment.fee.official_receipt_no', 'OR 98412');
        $this->assertNotNull($r->fresh()->paid_at);

        // Paid once in offerings, and that line follows the request.
        $line = Offering::where('request_id', $r->request_id)->sole();
        $this->assertSame('Certificate fee', $line->category);
        $this->assertSame(100.0, (float) $line->amount);
        $this->patchJson("/api/offerings/{$line->offering_id}", ['category' => 'Donation', 'amount' => 1, 'received_on' => now()->toDateString()])->assertConflict();

        $this->postJson("{$base}/complete")->assertOk()->assertJsonPath('data.status', 'Completed');
        foreach (['REQUEST_PAYMENT_SCHEDULED', 'REQUEST_PAYMENT_RECORDED'] as $action) {
            $this->assertTrue(AuditLog::where('action', $action)->where('record_id_affected', $r->request_id)->exists(), $action);
        }
    }

    public function test_a_request_with_no_fee_is_released_without_payment(): void
    {
        $r = $this->approvedRequest();
        $base = "/api/secretary/record-requests/{$r->request_id}";

        $this->actingAs($this->staff)->postJson("{$base}/ready")->assertOk();
        $this->postJson("{$base}/complete")->assertOk();
        $this->assertSame(0, Offering::where('request_id', $r->request_id)->count());
    }

    public function test_payment_steps_need_an_approved_request(): void
    {
        $r = $this->approvedRequest();
        $r->forceFill(['status' => RecordRequestStatus::Pending, 'approved_by_priest_id' => null, 'decided_at' => null])->save();

        $this->actingAs($this->staff)->postJson("/api/secretary/record-requests/{$r->request_id}/payment-schedule", [
            'fee' => 100, 'date' => CarbonImmutable::now('Asia/Manila')->addDay()->toDateString(), 'start' => '09:00', 'end' => '11:00',
        ])->assertConflict();
    }
}
