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
use Neos\ContentRepository\Core\Projection\ContentGraph\Node;
use Neos\ContentRepository\Core\SharedModel\Node\NodeAddress;

/**
 * The node a deep link points to, this can be a document or a content node.
 * This represents a request to the UI, to focus a certain node for the editor.
 *
 * @internal
 */
final readonly class FocusTarget implements JsonSerializable
{
    public function __construct(
        public NodeAddress $documentNodeAddress,
        public string $contextPath,
        public string $identifier
    ) {
    }

    public static function forNode(Node $node, NodeAddress $documentNodeAddress): self
    {
        return new self(
            $documentNodeAddress,
            NodeAddress::fromNode($node)->toJson(),
            $node->aggregateId->value
        );
    }

    /**
     * @return array{contextPath: string, identifier: string}
     */
    public function jsonSerialize(): array
    {
        return [
            'contextPath' => $this->contextPath,
            'identifier' => $this->identifier,
        ];
    }
}
