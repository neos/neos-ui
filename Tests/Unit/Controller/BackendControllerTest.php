<?php

declare(strict_types=1);

namespace Neos\Neos\Ui\Tests\Unit\Controller;

use Neos\ContentRepository\Core\DimensionSpace\DimensionSpacePoint;
use Neos\ContentRepository\Core\DimensionSpace\OriginDimensionSpacePoint;
use Neos\ContentRepository\Core\Feature\NodeModification\Dto\SerializedPropertyValues;
use Neos\ContentRepository\Core\Infrastructure\Property\PropertyConverter;
use Neos\ContentRepository\Core\NodeType\NodeTypeName;
use Neos\ContentRepository\Core\Projection\ContentGraph\ContentSubgraphInterface;
use Neos\ContentRepository\Core\Projection\ContentGraph\Filter\FindClosestNodeFilter;
use Neos\ContentRepository\Core\Projection\ContentGraph\Node;
use Neos\ContentRepository\Core\Projection\ContentGraph\NodeTags;
use Neos\ContentRepository\Core\Projection\ContentGraph\PropertyCollection;
use Neos\ContentRepository\Core\Projection\ContentGraph\Timestamps;
use Neos\ContentRepository\Core\Projection\ContentGraph\VisibilityConstraints;
use Neos\ContentRepository\Core\SharedModel\ContentRepository\ContentRepositoryId;
use Neos\ContentRepository\Core\SharedModel\Node\NodeAddress;
use Neos\ContentRepository\Core\SharedModel\Node\NodeAggregateClassification;
use Neos\ContentRepository\Core\SharedModel\Node\NodeAggregateId;
use Neos\ContentRepository\Core\SharedModel\Workspace\WorkspaceName;
use Neos\Neos\Ui\Controller\BackendController;
use Neos\Neos\Ui\Domain\InitialData\FocusTarget;
use Neos\Neos\Ui\Domain\InitialData\FocusTargetNotFound;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Serializer\Serializer;

/**
 * Test cases for the content element resolution of {@see BackendController}
 */
class BackendControllerTest extends TestCase
{
    #[Test]
    public function anUnknownNodeIsResolvedToNull(): void
    {
        $subject = new TestableBackendController();

        self::assertNull($subject->callResolveFocusTarget($this->createSubgraph(), null));
    }

    #[Test]
    public function anElementWithoutDocumentAncestorIsResolvedToNull(): void
    {
        $subject = new TestableBackendController();

        $element = $this->createNode('aeb4e5b0-1a1a-4a1a-8a1a-1a1a1a1a1a1', 'Neos.Neos:Content');
        $subgraph = $this->createSubgraph();
        $subgraph->method('findClosestNode')->willReturn(null);

        self::assertNull($subject->callResolveFocusTarget($subgraph, $element));
    }

    #[Test]
    public function anElementIsResolvedToItsDocumentNodeAndContextPath(): void
    {
        $subject = new TestableBackendController();

        $documentNode = $this->createNode('11111111-1111-1111-1111-111111111111', 'Neos.Neos:Document');
        $element = $this->createNode('aeb4e5b0-1a1a-4a1a-8a1a-1a1a1a1a1a1', 'Neos.Neos:Content');

        $subgraph = $this->createSubgraph();
        $subgraph->method('findClosestNode')->willReturn($documentNode);

        $result = $subject->callResolveFocusTarget($subgraph, $element);

        self::assertNotNull($result);
        self::assertEquals(NodeAddress::fromNode($documentNode), $result->documentNodeAddress);
        self::assertEquals(NodeAddress::fromNode($element)->toJson(), $result->contextPath);
        self::assertEquals($element->aggregateId->value, $result->identifier);
    }

    #[Test]
    public function theFocusTargetIsSerializedForTheInitialState(): void
    {
        $subject = new TestableBackendController();

        $documentNode = $this->createNode('11111111-1111-1111-1111-111111111111', 'Neos.Neos:Document');
        $element = $this->createNode('aeb4e5b0-1a1a-4a1a-8a1a-1a1a1a1a1a1', 'Neos.Neos:Content');

        $subgraph = $this->createSubgraph();
        $subgraph->method('findClosestNode')->willReturn($documentNode);

        $result = $subject->callResolveFocusTarget($subgraph, $element);

        self::assertNotNull($result);
        self::assertEquals([
            'contextPath' => NodeAddress::fromNode($element)->toJson(),
            'identifier' => $element->aggregateId->value,
        ], $result->jsonSerialize());
    }

    #[Test]
    public function aFocusTargetThatCouldNotBeResolvedIsSerializedAsError(): void
    {
        self::assertEquals(['error' => 'notFound'], (new FocusTargetNotFound())->jsonSerialize());
    }

    #[Test]
    public function theDocumentAncestorIsLookedUpWithTheDocumentNodeTypeFilter(): void
    {
        $subject = new TestableBackendController();

        $documentNode = $this->createNode('11111111-1111-1111-1111-111111111111', 'Neos.Neos:Document');
        $element = $this->createNode('aeb4e5b0-1a1a-4a1a-8a1a-1a1a1a1a1a1', 'Neos.Neos:Content');

        $subgraph = $this->createSubgraph();
        $subgraph->expects(self::once())
            ->method('findClosestNode')
            ->with(
                $element->aggregateId,
                FindClosestNodeFilter::create(nodeTypes: 'Neos.Neos:Document')
            )
            ->willReturn($documentNode);

        self::assertNotNull($subject->callResolveFocusTarget($subgraph, $element));
    }

    private function createSubgraph(): ContentSubgraphInterface
    {
        return $this->createMock(ContentSubgraphInterface::class);
    }

    private function createNode(string $aggregateId, string $nodeTypeName): Node
    {
        return Node::create(
            contentRepositoryId: ContentRepositoryId::fromString('default'),
            workspaceName: WorkspaceName::forLive(),
            dimensionSpacePoint: DimensionSpacePoint::createWithoutDimensions(),
            aggregateId: NodeAggregateId::fromString($aggregateId),
            originDimensionSpacePoint: OriginDimensionSpacePoint::createWithoutDimensions(),
            classification: NodeAggregateClassification::CLASSIFICATION_REGULAR,
            nodeTypeName: NodeTypeName::fromString($nodeTypeName),
            properties: new PropertyCollection(
                serializedPropertyValues: SerializedPropertyValues::createEmpty(),
                propertyConverter: new PropertyConverter(new Serializer()),
            ),
            name: null,
            tags: NodeTags::createEmpty(),
            timestamps: Timestamps::create(
                created: new \DateTimeImmutable(timezone: new \DateTimeZone('UTC')),
                originalCreated: new \DateTimeImmutable(timezone: new \DateTimeZone('UTC')),
                lastModified: null,
                originalLastModified: null,
            ),
            visibilityConstraints: VisibilityConstraints::createEmpty(),
        );
    }
}

/**
 * Exposes the content element resolution for testing
 */
class TestableBackendController extends BackendController
{
    public function callResolveFocusTarget(
        ContentSubgraphInterface $subgraph,
        ?Node $node
    ): ?FocusTarget {
        return $this->resolveFocusTarget($subgraph, $node);
    }
}
