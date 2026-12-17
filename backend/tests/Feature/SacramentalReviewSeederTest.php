<?php

namespace Tests\Feature;

use App\Enums\ApprovalStatus;
use App\Models\SacramentalRecord;
use App\Models\SacramentalRecordCorrection;
use Database\Seeders\AdminUserSeeder;
use Database\Seeders\ReferenceDataSeeder;
use Database\Seeders\SacramentalRegisterSeeder;
use Database\Seeders\SacramentalReviewSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SacramentalReviewSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->app['env'] = 'production';
        putenv('ADMIN_PASSWORD=Strong-Admin-Pass-1');
        $_ENV['ADMIN_PASSWORD'] = $_SERVER['ADMIN_PASSWORD'] = 'Strong-Admin-Pass-1';
        $this->seed([ReferenceDataSeeder::class, AdminUserSeeder::class]);
    }

    protected function tearDown(): void
    {
        foreach (['ADMIN_PASSWORD', 'SEED_SAMPLE_REGISTERS'] as $name) {
            putenv($name);
            unset($_ENV[$name], $_SERVER[$name]);
        }

        parent::tearDown();
    }

    public function test_with_the_flag_each_register_gets_one_correction_waiting_and_a_rerun_adds_none(): void
    {
        putenv('SEED_SAMPLE_REGISTERS=true');
        $_ENV['SEED_SAMPLE_REGISTERS'] = $_SERVER['SEED_SAMPLE_REGISTERS'] = 'true';

        $this->seed([SacramentalRegisterSeeder::class, SacramentalReviewSeeder::class, SacramentalReviewSeeder::class]);

        $pending = SacramentalRecordCorrection::query()->with('record.sacramentType')->where('status', ApprovalStatus::Pending->value)->get();
        $this->assertEqualsCanonicalizing(['Baptism', 'Confirmation', 'Marriage', 'Burial'], $pending->map(fn ($c) => $c->record->sacramentType->name)->all());
        $pending->each(fn ($c) => $this->assertCount(1, $c->changes));
    }

    public function test_production_without_the_flag_adds_no_sample_registers(): void
    {
        $this->seed([SacramentalRegisterSeeder::class, SacramentalReviewSeeder::class]);

        $this->assertSame(0, SacramentalRecord::count());
        $this->assertSame(0, SacramentalRecordCorrection::count());
    }
}
