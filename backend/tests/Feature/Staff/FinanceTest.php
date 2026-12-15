<?php

namespace Tests\Feature\Staff;

use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\User;
use App\Support\DisplayName;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private User $staff;

    private User $checker;

    private User $priest;

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-07-20 10:00', 'Asia/Manila'));
        $this->staff = User::factory()->role(UserRole::ParishStaff)->create();
        $this->checker = User::factory()->role(UserRole::ParishStaff)->create();
        $this->priest = User::factory()->role(UserRole::ParishPriest)->create(['first_name' => 'Antonio', 'last_name' => 'Reyes']);
    }

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    /**
     * @return array<string, mixed>
     */
    private function disbursement(array $overrides = []): array
    {
        return ['fund_key' => 'utilities', 'description' => 'Meralco bill', 'amount' => 1000, 'spent_on' => '2026-07-10', 'approved_by' => 'Fr. Antonio Reyes', ...$overrides];
    }

    /** Records a collection as the secretary and has a second person verify it. */
    private function collect(float $amount, string $on, string $category = 'Sunday collection', bool $verify = true): string
    {
        $id = $this->actingAs($this->staff)->postJson('/api/offerings', ['category' => $category, 'amount' => $amount, 'received_on' => $on])->assertCreated()->json('offering.id');
        if ($verify) {
            $this->actingAs($this->checker)->postJson("/api/offerings/{$id}/verify")->assertOk();
        }

        return $id;
    }

    public function test_allocation_starts_with_the_suggested_split_and_must_total_100(): void
    {
        $this->actingAs($this->staff)->getJson('/api/secretary/fund-allocation')
            ->assertOk()->assertJsonCount(8, 'funds')
            ->assertJsonPath('funds.2.name', 'Personnel Salaries and Honoraria')->assertJsonPath('funds.2.percent', 20)
            ->assertJsonPath('opening_balance', 0);

        $funds = FundAllocation::DEFAULTS;
        $funds[0]['percent'] = 12.5;
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $funds])
            ->assertUnprocessable()->assertJsonValidationErrors(['funds' => 'The percentages add up to 102.5%. They must total exactly 100%.']);

        $funds[7]['percent'] = 2.5;
        $funds[] = ['name' => 'Bell Tower Fund', 'percent' => 0];
        $funds[1]['name'] = 'Utilities';
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 150000.5, 'funds' => $funds])
            ->assertOk()->assertJsonCount(9, 'funds')
            ->assertJsonPath('funds.1.key', 'utilities')->assertJsonPath('funds.1.name', 'Utilities')
            ->assertJsonPath('opening_balance', 150000.5);

        $this->assertStringStartsWith('fund-', $this->getJson('/api/secretary/fund-allocation')->json('funds.8.key'));
        $this->assertDatabaseHas(AuditLog::class, ['action' => 'FUND_ALLOCATION_UPDATED']);

        $funds[1]['name'] = ' church maintenance and repairs ';
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $funds])->assertUnprocessable()->assertJsonValidationErrors(['funds.1.name']);
    }

    public function test_a_second_person_verifies_a_collection_and_fixes_its_split(): void
    {
        $id = $this->collect(32540.20, '2026-07-05', verify: false);

        // Before verification the breakdown is a preview, and the recorder can't verify their own entry.
        $this->actingAs($this->staff)->getJson('/api/offerings?from=2026-07&to=2026-07')
            ->assertJsonPath('data.0.verified_by', null)->assertJsonPath('data.0.can_verify', false)
            ->assertJsonPath('data.0.breakdown.0.fund_name', 'Personnel Salaries and Honoraria')->assertJsonPath('data.0.breakdown.0.amount', 6508.04);
        $this->postJson("/api/offerings/{$id}/verify")->assertConflict();

        $verifier = DisplayName::of($this->checker);
        $this->actingAs($this->checker)->postJson("/api/offerings/{$id}/verify")->assertOk()
            ->assertJsonPath('offering.verified_by', $verifier)->assertJsonPath('offering.can_verify', false);

        // Changing the percentages later leaves the verified split alone.
        $funds = FundAllocation::DEFAULTS;
        [$funds[0]['percent'], $funds[2]['percent']] = [30, 0];
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $funds])->assertOk();
        $breakdown = collect($this->getJson('/api/offerings?from=2026-07&to=2026-07')->json('data.0.breakdown'))->keyBy('fund_key');
        $this->assertSame(6508.04, $breakdown['personnel']['amount']);
        $this->assertSame(3254020, (int) round($breakdown->sum('amount') * 100));

        // Verified entries are locked; only the priest reopens them.
        $this->actingAs($this->staff)->patchJson("/api/offerings/{$id}", ['category' => 'Sunday collection', 'amount' => 1, 'received_on' => '2026-07-05'])->assertConflict();
        $this->deleteJson("/api/offerings/{$id}")->assertConflict();
        $this->postJson("/api/offerings/{$id}/reopen")->assertForbidden();
        $this->actingAs($this->priest)->postJson("/api/offerings/{$id}/reopen")->assertOk()->assertJsonPath('offering.verified_by', null);
        $this->assertDatabaseCount('offering_allocations', 0);

        foreach (['COLLECTION_VERIFIED', 'COLLECTION_REOPENED'] as $action) {
            $this->assertDatabaseHas(AuditLog::class, ['action' => $action, 'record_id_affected' => $id]);
        }
    }

    public function test_the_dashboard_counts_verified_collections_toward_the_funds(): void
    {
        $this->actingAs($this->staff)->putJson('/api/secretary/fund-allocation', ['opening_balance' => 200000, 'funds' => FundAllocation::DEFAULTS])->assertOk();
        $this->collect(30000.20, '2026-07-05');
        $this->collect(2540.00, '2026-07-12', 'Donation', verify: false);
        $this->collect(5000.00, '2026-06-28');

        $this->actingAs($this->staff)->postJson('/api/secretary/expenses', $this->disbursement(['amount' => 6200.15]))->assertCreated();
        $this->postJson('/api/secretary/expenses', $this->disbursement(['fund_key' => 'personnel', 'description' => 'Sacristan honoraria', 'amount' => 18780, 'spent_on' => '2026-07-15']))->assertCreated();
        $this->postJson('/api/secretary/expenses', $this->disbursement(['fund_key' => 'utilities', 'description' => 'June water bill', 'amount' => 300, 'spent_on' => '2026-06-20']))->assertCreated();

        $this->getJson('/api/secretary/finance?month=2026-07')->assertOk()
            ->assertJsonPath('currency', 'PHP')
            ->assertJsonPath('income', 32540.2)
            ->assertJsonPath('expenses', 24980.15)
            ->assertJsonPath('net', 7560.05)
            ->assertJsonPath('unallocated', 2540)
            ->assertJsonPath('waiting', ['entries' => 1, 'total' => 2540])
            ->assertJsonPath('fund_balance', 212260.05)
            ->assertJsonPath('allocation.1.key', 'utilities')
            // 15% of the verified ₱30,000.20 this month.
            ->assertJsonPath('allocation.1.allocated', 4500.03)
            ->assertJsonPath('allocation.1.spent', 6200.15)
            ->assertJsonPath('allocation.1.remaining', -1700.12)
            ->assertJsonPath('allocation.1.excess', 1700.12)
            // The fund's balance carries June over: 750 + 4500.03 allocated, 300 + 6200.15 spent.
            ->assertJsonPath('allocation.1.balance', -1250.12)
            ->assertJsonCount(6, 'trend')
            ->assertJsonPath('trend.4', ['month' => '2026-06', 'collections' => 5000, 'disbursements' => 300, 'net' => 4700]);
    }

    public function test_disbursements_need_an_approver_and_keep_their_receipts(): void
    {
        Storage::fake('local');
        $this->actingAs($this->staff)->postJson('/api/secretary/expenses', $this->disbursement(['approved_by' => '']))
            ->assertUnprocessable()->assertJsonValidationErrors(['approved_by' => 'Enter who authorized this disbursement.']);

        $listing = $this->getJson('/api/secretary/expenses?from=2026-07&to=2026-07')->assertOk();
        $this->assertContains('Fr. Antonio Reyes', $listing->json('approvers'));

        $id = $this->postJson('/api/secretary/expenses', $this->disbursement())->assertCreated()->assertJsonPath('expense.approved_by', 'Fr. Antonio Reyes')->json('expense.id');
        $this->post("/api/secretary/expenses/{$id}/receipts", ['file' => UploadedFile::fake()->create('notes.txt', 5, 'text/plain')], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $receipt = $this->post("/api/secretary/expenses/{$id}/receipts", ['file' => UploadedFile::fake()->create('meralco-or.pdf', 120, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('expense.receipts.0.file_name', 'meralco-or.pdf')->json('expense.receipts.0.id');

        $url = $this->getJson("/api/secretary/expenses/{$id}/receipts/{$receipt}/link")->assertOk()->json('url');
        $this->get($url)->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->get(route('expense-receipts.file', ['receipt' => $receipt]))->assertForbidden();

        $this->deleteJson("/api/secretary/expenses/{$id}/receipts/{$receipt}")->assertOk()->assertJsonCount(0, 'expense.receipts');
        $this->assertSame([], Storage::disk('local')->allFiles('receipts'));
        $this->assertDatabaseHas(AuditLog::class, ['action' => 'RECEIPT_ADDED', 'record_id_affected' => $id]);
    }

    public function test_spending_on_a_removed_fund_still_shows_under_its_old_name(): void
    {
        $this->actingAs($this->staff)->postJson('/api/secretary/expenses', $this->disbursement(['fund_key' => 'emergency', 'description' => 'Typhoon relief', 'spent_on' => '2026-07-02']))->assertCreated();
        $funds = array_values(array_filter(FundAllocation::DEFAULTS, fn ($f) => $f['key'] !== 'emergency'));
        $funds[0]['percent'] += 5;
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $funds])->assertOk();

        $this->getJson('/api/secretary/finance?month=2026-07')
            ->assertJsonPath('allocation.7.name', 'Emergency and Development Fund')
            ->assertJsonPath('allocation.7.percent', null)
            ->assertJsonPath('allocation.7.spent', 1000);
        $this->getJson('/api/secretary/expenses?from=2026-07&to=2026-07')->assertJsonPath('data.0.fund_current', false);
        $this->postJson('/api/secretary/expenses', $this->disbursement(['fund_key' => 'emergency']))->assertUnprocessable()->assertJsonValidationErrors(['fund_key']);
    }

    public function test_disbursements_are_corrected_and_deleted_with_an_audit_trail(): void
    {
        $id = $this->actingAs($this->staff)->postJson('/api/secretary/expenses', $this->disbursement(['fund_key' => 'administrative', 'description' => 'Bond paper', 'amount' => 450, 'spent_on' => '2026-07-01']))->json('expense.id');

        $this->patchJson("/api/secretary/expenses/{$id}", $this->disbursement(['fund_key' => 'administrative', 'amount' => 480, 'spent_on' => '2026-07-21']))
            ->assertUnprocessable()->assertJsonValidationErrors(['spent_on']);
        $this->patchJson("/api/secretary/expenses/{$id}", $this->disbursement(['fund_key' => 'administrative', 'description' => 'Bond paper', 'payee' => 'National Book Store', 'amount' => 480, 'spent_on' => '2026-07-01']))
            ->assertOk()->assertJsonPath('expense.amount', 480)->assertJsonPath('expense.payee', 'National Book Store');
        $this->deleteJson("/api/secretary/expenses/{$id}")->assertNoContent();

        $this->assertSame(['EXPENSE_RECORDED', 'EXPENSE_UPDATED', 'EXPENSE_DELETED'], AuditLog::query()->where('record_id_affected', $id)->orderBy('timestamp')->orderBy('log_id')->pluck('action')->all());
    }

    public function test_quarterly_report_shows_totals_funds_unallocated_and_history(): void
    {
        $this->actingAs($this->staff)->putJson('/api/secretary/fund-allocation', ['opening_balance' => 10000, 'funds' => FundAllocation::DEFAULTS])->assertOk();
        $this->collect(100000, '2026-07-05');
        $this->collect(4000, '2026-05-10', 'Donation', verify: false);
        $this->collect(500, '2026-03-31');
        $this->actingAs($this->staff)->postJson('/api/secretary/expenses', $this->disbursement(['fund_key' => 'formation', 'amount' => 12000, 'spent_on' => '2026-07-08', 'payee' => 'Youth camp']))->assertCreated();

        $this->getJson('/api/secretary/finance/report?period=quarterly&year=2026&quarter=2')->assertOk()
            ->assertJsonPath('title', 'Quarterly financial report')
            ->assertJsonPath('period', 'Q2 2026 (April to June)')
            ->assertJsonPath('summary.collections', 4000)->assertJsonPath('summary.unallocated', 4000)
            ->assertJsonPath('summary.opening_balance', 10500)->assertJsonPath('summary.closing_balance', 14500)
            ->assertJsonCount(3, 'months');

        $this->getJson('/api/secretary/finance/report?period=monthly&month=2026-07')->assertOk()
            ->assertJsonPath('summary.collections', 100000)->assertJsonPath('summary.disbursements', 12000)
            ->assertJsonPath('funds.5.name', 'Youth and Religious Formation')
            ->assertJsonPath('funds.5.allocated', 10000)->assertJsonPath('funds.5.spent', 12000)->assertJsonPath('funds.5.excess', 2000)
            ->assertJsonPath('funds.7.allocated', 5000)
            ->assertJsonPath('collections.0.verified_by', DisplayName::of($this->checker))
            ->assertJsonPath('disbursements.0.approved_by', 'Fr. Antonio Reyes')
            ->assertJsonCount(0, 'months');

        $this->getJson('/api/secretary/finance/report?period=annual&year=2026')->assertOk()
            ->assertJsonPath('summary.collections', 104500)->assertJsonCount(12, 'months');
        $this->getJson('/api/secretary/finance/report?period=quarterly&year=2026')->assertUnprocessable()->assertJsonValidationErrors('quarter');
    }

    public function test_the_priest_monitors_the_finances_read_only(): void
    {
        Storage::fake('local');
        $this->collect(1000, '2026-07-05');
        $id = $this->actingAs($this->staff)->postJson('/api/secretary/expenses', $this->disbursement())->json('expense.id');
        $receipt = $this->post("/api/secretary/expenses/{$id}/receipts", ['file' => UploadedFile::fake()->create('or.pdf', 50, 'application/pdf')], ['Accept' => 'application/json'])->json('expense.receipts.0.id');

        $this->actingAs($this->priest);
        $this->getJson('/api/priest/finance?month=2026-07')->assertOk()->assertJsonPath('income', 1000);
        $this->getJson('/api/priest/finance/report?period=monthly&month=2026-07')->assertOk()->assertJsonPath('summary.disbursements', 1000);
        $this->getJson('/api/priest/fund-allocation')->assertOk()->assertJsonCount(8, 'funds');
        $this->getJson('/api/priest/expenses?from=2026-07&to=2026-07')->assertOk()->assertJsonPath('data.0.approved_by', 'Fr. Antonio Reyes');
        $this->getJson("/api/priest/expenses/{$id}/receipts/{$receipt}/link")->assertOk()->assertJsonStructure(['url']);

        // Nothing to change from the priest's side.
        $this->postJson('/api/priest/expenses', $this->disbursement())->assertMethodNotAllowed();
        $this->postJson('/api/secretary/expenses', $this->disbursement())->assertForbidden();
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => FundAllocation::DEFAULTS])->assertForbidden();
        // Other portals see none of it.
        $this->actingAs(User::factory()->role(UserRole::PpcOfficer)->create())->getJson('/api/priest/finance')->assertForbidden();
    }

    public function test_only_the_parish_office_reaches_the_finance_pages(): void
    {
        $this->actingAs($this->priest);
        $this->getJson('/api/secretary/finance')->assertForbidden();
        $this->getJson('/api/secretary/finance/report?period=annual&year=2026')->assertForbidden();
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => FundAllocation::DEFAULTS])->assertForbidden();
    }
}
