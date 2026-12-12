<?php

declare(strict_types=1);

/**
 * Prepended (`php -d auto_prepend_file=…`) to a child process whose test must
 * control the whole environment. proc_open() does not pass a variable whose
 * value is empty, so without this an empty value falls through to the
 * checkout's own .env and the child sees the developer's real setting.
 * Env loads once per process, so loading a file that does not exist here
 * leaves the child with only the variables the test passed.
 */
require_once dirname(__DIR__, 2) . '/src/Core/Env.php';

App\Core\Env::load(__DIR__ . '/without-dotenv.none');
