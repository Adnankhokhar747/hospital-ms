<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('hospitals', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('code')->unique();
            $table->string('phone')->nullable();
            $table->string('email')->nullable();
            $table->text('address')->nullable();
            $table->string('logo_path')->nullable();
            $table->string('status')->default('active'); // active | suspended
            $table->date('subscription_expires_at')->nullable();
            $table->json('modules');
            // null = unlimited
            $table->unsignedInteger('max_doctors')->nullable();
            $table->unsignedInteger('max_patients')->nullable();
            $table->unsignedInteger('max_employees')->nullable();
            $table->unsignedInteger('max_users')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('hospitals');
    }
};
