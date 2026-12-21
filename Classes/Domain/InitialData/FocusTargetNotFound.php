<?php

/*
 * This file is part of the Neos.Neos.Ui package.
 *
 * (c) Contributors of the Neos Project - www.neos.io
 *
 * This package is Open Source Software. For the full copyright and license
 * information, please view the LICENSE file which was distributed with this
 * source code.
 */

declare(strict_types=1);

namespace Neos\Neos\Ui\Domain\InitialData;

use JsonSerializable;

/**
 * The content element a deep link pointed to could not be resolved.
 *
 * @internal
 */
final readonly class FocusTargetNotFound implements JsonSerializable
{
    public const ERROR = 'notFound';

    /**
     * Only plain values are passed on to the initial state, as it is serialized to json.
     *
     * @return array{error: string}
     */
    public function jsonSerialize(): array
    {
        return ['error' => self::ERROR];
    }
}
