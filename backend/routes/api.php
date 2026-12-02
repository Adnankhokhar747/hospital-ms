<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\Hospital\DoctorController;
use App\Http\Controllers\Hospital\DoctorShareController;
use App\Http\Controllers\Hospital\LabOrderController;
use App\Http\Controllers\Hospital\LabTestController;
use App\Http\Controllers\Hospital\PatientController;
use App\Http\Controllers\Hospital\ReportController;
use App\Http\Controllers\Hospital\UserController;
use App\Http\Controllers\Hospital\VisitController;
use App\Http\Controllers\Platform\HospitalController;
use Illuminate\Support\Facades\Route;

Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('auth/me', [AuthController::class, 'me']);
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::post('auth/change-password', [AuthController::class, 'changePassword']);

    /*
    | Platform (super admin): hospitals, modules, limits
    */
    Route::prefix('platform')->middleware('super_admin')->group(function () {
        Route::get('meta', [HospitalController::class, 'meta']);
        Route::get('dashboard', [HospitalController::class, 'dashboard']);
        Route::get('hospitals', [HospitalController::class, 'index']);
        Route::post('hospitals', [HospitalController::class, 'store']);
        Route::get('hospitals/{hospital}', [HospitalController::class, 'show']);
        Route::put('hospitals/{hospital}', [HospitalController::class, 'update']);
        Route::patch('hospitals/{hospital}/status', [HospitalController::class, 'setStatus']);
        Route::post('hospitals/{hospital}/reset-admin-password', [HospitalController::class, 'resetAdminPassword']);
        Route::delete('hospitals/{hospital}', [HospitalController::class, 'destroy']);
    });

    /*
    | Hospital side (every query auto-scoped to the user's hospital)
    */
    Route::middleware('hospital')->group(function () {
        Route::get('dashboard', [ReportController::class, 'dashboard']);
        Route::get('meta', fn () => [
            'roles' => collect(config('hms.roles'))->map(fn ($l, $k) => ['key' => $k, 'label' => $l])->values(),
            'payment_methods' => config('hms.payment_methods'),
        ]);

        Route::middleware('role:hospital_admin')->group(function () {
            Route::apiResource('users', UserController::class)->except('show');
        });

        Route::middleware('module:opd')->group(function () {
            Route::get('doctors', [DoctorController::class, 'index']);
            Route::get('doctors/{doctor}', [DoctorController::class, 'show']);
            Route::middleware('role:hospital_admin')->group(function () {
                Route::post('doctors', [DoctorController::class, 'store']);
                Route::put('doctors/{doctor}', [DoctorController::class, 'update']);
                Route::delete('doctors/{doctor}', [DoctorController::class, 'destroy']);
            });

            Route::get('patients', [PatientController::class, 'index']);
            Route::post('patients', [PatientController::class, 'store']);
            Route::get('patients/{patient}', [PatientController::class, 'show']);
            Route::put('patients/{patient}', [PatientController::class, 'update']);
            Route::get('patients/{patient}/ledger', [PatientController::class, 'ledger']);
            Route::post('patients/{patient}/payments', [PatientController::class, 'payment']);

            Route::get('visits', [VisitController::class, 'index']);
            Route::get('visits/quote', [VisitController::class, 'quote']);
            Route::get('visits/queue', [VisitController::class, 'queue']);
            Route::post('visits', [VisitController::class, 'store']);
            Route::get('visits/{visit}', [VisitController::class, 'show']);
            Route::patch('visits/{visit}/status', [VisitController::class, 'updateStatus']);
        });

        Route::prefix('doctor-share')->middleware('module:doctor_share')->group(function () {
            Route::get('me', [DoctorShareController::class, 'me'])->middleware('role:doctor');
            // statement/earnings: admin & accountant for any doctor, doctor login for himself (checked in controller)
            Route::get('doctors/{doctor}/statement', [DoctorShareController::class, 'statement']);
            Route::get('doctors/{doctor}/earnings', [DoctorShareController::class, 'earnings']);

            Route::middleware('role:hospital_admin,accountant')->group(function () {
                Route::get('summary', [DoctorShareController::class, 'summary']);
                Route::get('payouts', [DoctorShareController::class, 'payouts']);
                Route::post('payouts', [DoctorShareController::class, 'storePayout']);
                Route::get('payouts/{payout}', [DoctorShareController::class, 'showPayout']);
            });
            Route::delete('payouts/{payout}', [DoctorShareController::class, 'destroyPayout'])->middleware('role:hospital_admin');
        });

        Route::prefix('lab')->middleware('module:laboratory')->group(function () {
            Route::get('tests', [LabTestController::class, 'index']);
            Route::get('tests/categories', [LabTestController::class, 'categories']);
            Route::get('tests/{test}', [LabTestController::class, 'show']);
            Route::middleware('role:hospital_admin')->group(function () {
                Route::post('tests', [LabTestController::class, 'store']);
                Route::post('tests/import-defaults', [LabTestController::class, 'importDefaults']);
                Route::put('tests/{test}', [LabTestController::class, 'update']);
                Route::delete('tests/{test}', [LabTestController::class, 'destroy']);
            });

            Route::get('orders', [LabOrderController::class, 'index']);
            Route::post('orders', [LabOrderController::class, 'store']);
            Route::get('orders/{order}', [LabOrderController::class, 'show']);
            Route::post('orders/{order}/payments', [LabOrderController::class, 'payment']);
            Route::post('orders/{order}/cancel', [LabOrderController::class, 'cancel']);
            Route::post('orders/{order}/collect', [LabOrderController::class, 'collect']);
            Route::put('orders/{order}/items/{item}/results', [LabOrderController::class, 'saveResults']);
            Route::post('orders/{order}/items/{item}/verify', [LabOrderController::class, 'verify']);
        });

        Route::prefix('reports')->middleware('module:reports')->group(function () {
            Route::get('lab-tests', [ReportController::class, 'labTests']);
            Route::get('daily-cash', [ReportController::class, 'dailyCash']);
            Route::get('doctor-opd', [ReportController::class, 'doctorOpd']);
            Route::get('referrals', [ReportController::class, 'referrals']);
            Route::get('dues', [ReportController::class, 'dues']);
        });
    });
});
