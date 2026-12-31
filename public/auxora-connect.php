<?php
// Auxora Control-facing endpoint: a signed POST routed by the "do" field. Logic in app/cloud.php.
require __DIR__ . '/../app/core.php';
require __DIR__ . '/../app/schema.php';
require __DIR__ . '/../app/cloud.php';
migrate();
restro_connect_serve();
