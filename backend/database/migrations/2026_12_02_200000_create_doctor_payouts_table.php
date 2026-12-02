<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Money movements on a doctor's account. Earnings themselves come from visits
        // (visits.doctor_share / visits.referral_share), so cancelling a token reverses them automatically.
        Schema::create('doctor_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('doctor_id')->constrained()->cascadeOnDelete();
            $table->string('voucher_no');
            $table->date('payout_date');
            // payout = paid to doctor, deduction = reduces payable, bonus = adds to payable
            $table->string('type')->default('payout');
            $table->decimal('amount', 12, 2);
            $table->string('payment_method')->nullable();
            $table->string('reference_no')->nullable();
            $table->date('period_from')->nullable();
            $table->date('period_to')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'voucher_no']);
            $table->index(['hospital_id', 'doctor_id', 'payout_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('doctor_payouts');
    }
};
