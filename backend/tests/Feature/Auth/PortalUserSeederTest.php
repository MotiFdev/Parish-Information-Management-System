<?php

namespace Tests\Feature\Auth;

use App\Enums\UserRole;
use App\Models\User;
use Database\Seeders\PortalUserSeeder;
use Database\Seeders\ReferenceDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class PortalUserSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(ReferenceDataSeeder::class);
        $this->app['env'] = 'production';
    }

    protected function tearDown(): void
    {
        putenv('PORTAL_USERS_PASSWORD');
        unset($_ENV['PORTAL_USERS_PASSWORD'], $_SERVER['PORTAL_USERS_PASSWORD']);

        parent::tearDown();
    }

    public function test_production_creates_one_account_per_portal_role_with_the_configured_password(): void
    {
        putenv('PORTAL_USERS_PASSWORD=Strong-Portal-Pass-1');
        $_ENV['PORTAL_USERS_PASSWORD'] = $_SERVER['PORTAL_USERS_PASSWORD'] = 'Strong-Portal-Pass-1';

        $this->seed(PortalUserSeeder::class);

        foreach ([UserRole::ParishPriest, UserRole::ParishStaff, UserRole::GkkOfficer, UserRole::PyaKkkOfficer, UserRole::PpcOfficer] as $role) {
            $user = User::query()->whereHas('role', fn ($query) => $query->where('role_name', $role->value))->firstOrFail();
            $this->assertTrue(Hash::check('Strong-Portal-Pass-1', $user->password_hash), "{$role->value} has the wrong password.");
        }
    }

    public function test_production_without_a_password_creates_no_accounts(): void
    {
        $this->seed(PortalUserSeeder::class);

        $this->assertSame(0, User::count());
    }
}
