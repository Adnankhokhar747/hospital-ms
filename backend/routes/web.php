<?php

use Illuminate\Support\Facades\Route;

// The built React app (frontend/dist copied into public/) is served for every non-API path,
// so one address works on the LAN: http://server-pc/ . nginx does the same with try_files.
$spa = function () {
    abort_if(request()->is('api/*'), 404);
    $index = public_path('index.html');

    return is_file($index) ? response()->file($index, ['Cache-Control' => 'no-cache']) : view('welcome');
};
Route::get('/', $spa);
Route::fallback($spa);
