<?php

namespace Database\Seeders;

use App\Models\Doctor;
use App\Models\Hospital;
use App\Models\User;
use App\Services\LabService;
use App\Support\Tenant;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Platform super admin (controls all hospitals). CHANGE THIS PASSWORD after first login.
        User::updateOrCreate(['email' => 'admin@platform.test'], [
            'name' => 'Platform Admin',
            'password' => 'admin12345',
            'role' => 'super_admin',
        ]);

        // Demo hospital with all modules
        $hospital = Hospital::updateOrCreate(['code' => 'DEMO'], [
            'name' => 'Demo Hospital',
            'phone' => '0300-0000000',
            'address' => 'Main Road, City',
            'status' => 'active',
            'subscription_expires_at' => now()->addYear()->toDateString(),
            'modules' => array_keys(config('hms.modules')),
            'max_doctors' => 20,
            'max_patients' => 50000,
            'max_employees' => 100,
            'max_users' => 25,
        ]);

        User::updateOrCreate(['email' => 'admin@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Demo Admin', 'password' => 'demo12345', 'role' => 'hospital_admin',
        ]);
        User::updateOrCreate(['email' => 'reception@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Reception Desk', 'password' => 'demo12345', 'role' => 'receptionist',
        ]);

        $doctors = [
            ['name' => 'Dr. Ahmed Khan', 'specialization' => 'General Physician', 'room_no' => '1', 'consultation_fee' => 1000, 'followup_fee' => 500, 'followup_days' => 7, 'opd_share_value' => 60],
            ['name' => 'Dr. Sara Ali', 'specialization' => 'Gynecologist', 'room_no' => '2', 'consultation_fee' => 1500, 'followup_fee' => 700, 'followup_days' => 10, 'opd_share_value' => 70],
            ['name' => 'Dr. Usman Raza', 'specialization' => 'Child Specialist', 'room_no' => '3', 'consultation_fee' => 1200, 'followup_fee' => 600, 'followup_days' => 7, 'opd_share_value' => 65],
        ];
        foreach ($doctors as $d) {
            Doctor::withoutGlobalScopes()->updateOrCreate(
                ['hospital_id' => $hospital->id, 'name' => $d['name']],
                $d + ['type' => 'internal', 'opd_share_type' => 'percent', 'referral_share_type' => 'percent', 'referral_share_value' => 5]
            );
        }
        User::updateOrCreate(['email' => 'accounts@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Accountant', 'password' => 'demo12345', 'role' => 'accountant',
        ]);
        // Doctor login linked to Dr. Ahmed: sees his own queue and "My Earnings"
        $docUser = User::updateOrCreate(['email' => 'ahmed@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Dr. Ahmed Khan', 'password' => 'demo12345', 'role' => 'doctor',
        ]);
        Doctor::withoutGlobalScopes()->where('hospital_id', $hospital->id)->where('name', 'Dr. Ahmed Khan')->update(['user_id' => $docUser->id]);

        Doctor::withoutGlobalScopes()->updateOrCreate(
            ['hospital_id' => $hospital->id, 'name' => 'Dr. Bilal (Outside Clinic)'],
            ['type' => 'external', 'specialization' => 'GP', 'referral_share_type' => 'percent', 'referral_share_value' => 10,
                'lab_share_type' => 'percent', 'lab_share_value' => 20]
        );
        Doctor::withoutGlobalScopes()->where('hospital_id', $hospital->id)->where('type', 'internal')
            ->update(['lab_share_type' => 'percent', 'lab_share_value' => 10]);

        User::updateOrCreate(['email' => 'lab@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Lab Technician', 'password' => 'demo12345', 'role' => 'lab',
        ]);

        // Standard lab test list for the demo hospital
        Tenant::set($hospital);
        app(LabService::class)->importDefaults();
        Tenant::set(null);
    }
}
