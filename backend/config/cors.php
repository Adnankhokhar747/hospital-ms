<?php

/*
| The React app is served from the same address as the API (nginx / Vite proxy), so browsers do not need
| cross-origin access. Other websites may not call the API unless listed in CORS_ALLOWED_ORIGINS
| (comma separated, e.g. "https://hms.example.com").
*/
return [
    'paths' => ['api/*'],
    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    'allowed_origins' => array_values(array_filter(array_map('trim', explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))))),
    'allowed_origins_patterns' => [],
    'allowed_headers' => ['Content-Type', 'Authorization', 'Accept', 'X-Requested-With'],
    'exposed_headers' => [],
    'max_age' => 3600,
    'supports_credentials' => false,
];
