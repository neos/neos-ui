<?php

declare(strict_types=1);

namespace Neos\Neos\Ui\Controller;

/*
 * This file is part of the Neos.Neos.Ui package.
 *
 * (c) Contributors of the Neos Project - www.neos.io
 *
 * This package is Open Source Software. For the full copyright and license
 * information, please view the LICENSE file which was distributed with this
 * source code.
 */

use Neos\ContentRepository\Core\ContentRepository;
use Neos\ContentRepository\Core\DimensionSpace\DimensionSpacePointSet;
use Neos\ContentRepository\Core\Feature\WorkspaceRebase\Exception\WorkspaceRebaseFailed;
use Neos\ContentRepository\Core\Projection\ContentGraph\ContentGraphInterface;
use Neos\ContentRepository\Core\Projection\ContentGraph\ContentSubgraphInterface;
use Neos\ContentRepository\Core\Projection\ContentGraph\Filter\FindClosestNodeFilter;
use Neos\ContentRepository\Core\Projection\ContentGraph\Node;
use Neos\ContentRepository\Core\Projection\ContentGraph\NodeAggregate;
use Neos\ContentRepository\Core\SharedModel\Node\NodeAddress;
use Neos\ContentRepository\Core\SharedModel\Workspace\WorkspaceName;
use Neos\ContentRepository\Core\SharedModel\Workspace\WorkspaceStatus;
use Neos\ContentRepositoryRegistry\ContentRepositoryRegistry;
use Neos\Flow\Annotations as Flow;
use Neos\Flow\Mvc\Controller\ActionController;
use Neos\Flow\Persistence\PersistenceManagerInterface;
use Neos\Neos\Domain\Repository\DomainRepository;
use Neos\Neos\Domain\Repository\SiteRepository;
use Neos\Neos\Domain\Service\NodeTypeNameFactory;
use Neos\Neos\Domain\Service\WorkspacePublishingService;
use Neos\Neos\Domain\Service\WorkspaceService;
use Neos\Neos\Domain\SubtreeTagging\NeosSubtreeTag;
use Neos\Neos\FrontendRouting\NodeUriBuilderFactory;
use Neos\Neos\FrontendRouting\SiteDetection\SiteDetectionResult;
use Neos\Neos\Service\UserService;
use Neos\Neos\Ui\Domain\InitialData\ConfigurationProviderInterface;
use Neos\Neos\Ui\Domain\InitialData\FocusTarget;
use Neos\Neos\Ui\Domain\InitialData\FocusTargetNotFound;
use Neos\Neos\Ui\Domain\InitialData\FrontendConfigurationProviderInterface;
use Neos\Neos\Ui\Domain\InitialData\InitialStateProviderInterface;
use Neos\Neos\Ui\Domain\InitialData\MenuProviderInterface;
use Neos\Neos\Ui\Domain\InitialData\NodeTypeGroupsAndRolesProviderInterface;
use Neos\Neos\Ui\Domain\InitialData\RoutesProviderInterface;
use Neos\Neos\Ui\Presentation\ApplicationView;

/**
 * @internal
 */
class BackendController extends ActionController
{
    /**
     * @var ApplicationView
     */
    protected $view;

    protected $defaultViewObjectName = ApplicationView::class;

    /**
     * @Flow\Inject
     * @var UserService
     */
    protected $userService;

    /**
     * @Flow\Inject
     * @var DomainRepository
     */
    protected $domainRepository;

    /**
     * @Flow\Inject
     * @var SiteRepository
     */
    protected $siteRepository;

    /**
     * @Flow\Inject
     * @var PersistenceManagerInterface
     */
    protected $persistenceManager;

    /**
     * @Flow\Inject
     * @var ContentRepositoryRegistry
     */
    protected $contentRepositoryRegistry;

    /**
     * @Flow\Inject
     * @var ConfigurationProviderInterface
     */
    protected $configurationProvider;

    /**
     * @Flow\Inject
     * @var RoutesProviderInterface
     */
    protected $routesProvider;

    /**
     * @Flow\Inject
     * @var FrontendConfigurationProviderInterface
     */
    protected $frontendConfigurationProvider;

    /**
     * @Flow\Inject
     * @var NodeTypeGroupsAndRolesProviderInterface
     */
    protected $nodeTypeGroupsAndRolesProvider;

    /**
     * @Flow\Inject
     * @var MenuProviderInterface
     */
    protected $menuProvider;

    /**
     * @Flow\Inject
     * @var InitialStateProviderInterface
     */
    protected $initialStateProvider;

    /**
     * @Flow\Inject
     * @var NodeUriBuilderFactory
     */
    protected $nodeUriBuilderFactory;

    /**
     * @Flow\Inject
     * @var WorkspaceService
     */
    protected $workspaceService;

    /**
     * @Flow\Inject
     * @var WorkspacePublishingService
     */
    protected $workspacePublishingService;

    /**
     * @Flow\InjectConfiguration(path="autoSyncPersonalWorkspaces")
     * @var bool
     */
    protected $autoSyncPersonalWorkspaces;

    /**
     * Displays the backend interface
     *
     * @param string|null $node The node that will be displayed. This can be any node; for content
     *                           elements the document they belong to is displayed and the element
     *                           itself is focused.
     * @return void
     */
    public function indexAction(?string $node = null)
    {
        $siteDetectionResult = SiteDetectionResult::fromRequest($this->request->getHttpRequest());
        $contentRepository = $this->contentRepositoryRegistry->get($siteDetectionResult->contentRepositoryId);

        $nodeAddress = $node !== null ? NodeAddress::fromJsonString($node) : null;
        $user = $this->userService->getBackendUser();

        if ($user === null) {
            $this->redirectToUri($this->uriBuilder->uriFor('index', [], 'Login', 'Neos.Neos'));
        }

        $this->workspaceService->createPersonalWorkspaceForUserIfMissing($siteDetectionResult->contentRepositoryId, $user);
        $workspace = $this->workspaceService->getPersonalWorkspaceForUser($siteDetectionResult->contentRepositoryId, $user->getId());

        if (
            $this->autoSyncPersonalWorkspaces
            && $workspace->status === WorkspaceStatus::OUTDATED
            && !$workspace->hasPublishableChanges()
        ) {
            try {
                $this->workspacePublishingService->rebaseWorkspace($siteDetectionResult->contentRepositoryId, $workspace->workspaceName);
            } catch (WorkspaceRebaseFailed) {
                // currently we don't have a way to provide this rebase error directly to the neos ui and have it solved.
                // instead we ignore it and have the editor trigger it again via the sync button.
            }
        }

        $contentGraph = $contentRepository->getContentGraph($workspace->workspaceName);

        // we assume that the ROOT node is always stored in the CR as "physical" node; so it is safe
        // to call the contentGraph here directly.
        $rootNodeAggregate = $contentGraph->findRootNodeAggregateByType(
            NodeTypeNameFactory::forSites()
        );
        if (!$rootNodeAggregate) {
            throw new \RuntimeException(sprintf('No sites root node found in content repository "%s", while fetching site node "%s"', $contentRepository->id->value, $siteDetectionResult->siteNodeName->value), 1724849303);
        }

        $resolvedNodeAddressIsSite = ($nodeAddress === null);
        if ($nodeAddress === null) {
            $nodeAddress = $this->resolveSiteNodeAddress(
                $contentRepository,
                $contentGraph,
                $rootNodeAggregate,
                $siteDetectionResult,
                $workspace->workspaceName
            );
        }

        $subgraph = $contentRepository->getContentSubgraph(
            $workspace->workspaceName,
            $nodeAddress->dimensionSpacePoint,
        );

        // The given node may be a content element; in that case the document it belongs to is
        // displayed and the element itself is focused.
        $focusTarget = null;
        $resolvedNode = $subgraph->findNodeById($nodeAddress->aggregateId);
        if ($resolvedNode === null || !$this->isDocumentNode($contentRepository, $resolvedNode)) {
            $resolvedFocusTarget = $this->resolveFocusTarget($subgraph, $resolvedNode);
            if ($resolvedFocusTarget instanceof FocusTarget) {
                $nodeAddress = $resolvedFocusTarget->documentNodeAddress;
                $resolvedNodeAddressIsSite = false;
                $focusTarget = $resolvedFocusTarget;
            } else {
                $focusTarget = new FocusTargetNotFound();
                $nodeAddress = $this->resolveSiteNodeAddress(
                    $contentRepository,
                    $contentGraph,
                    $rootNodeAggregate,
                    $siteDetectionResult,
                    $workspace->workspaceName
                );
                $resolvedNodeAddressIsSite = true;
            }
        }

        $documentNode = $subgraph->findNodeById($nodeAddress->aggregateId);
        if ($documentNode === null) {
            throw new \RuntimeException('Could not resolve document node for node address ' . $nodeAddress->toJson(), 1752862846);
        }
        if ($resolvedNodeAddressIsSite) {
            $siteNode = $documentNode;
        } else {
            $siteNode = $subgraph->findNodeByPath(
                $siteDetectionResult->siteNodeName->toNodeName(),
                $rootNodeAggregate->nodeAggregateId,
            );
            if ($siteNode === null) {
                throw new \RuntimeException('Could not resolve site node for name ' . $siteDetectionResult->siteNodeName->value, 1752862879);
            }
        }

        $this->view->setOption('title', 'Neos CMS');
        $this->view->assign('prefetchRoutes', $this->routesProvider->getPrefetchRoutes(
            uriBuilder: $this->controllerContext->getUriBuilder()
        ));
        $this->view->assign('initialData', [
            'configuration' =>
                $this->configurationProvider->getConfiguration(
                    contentRepository: $contentRepository,
                    uriBuilder: $this->controllerContext->getUriBuilder(),
                ),
            'routes' =>
                $this->routesProvider->getRoutes(
                    uriBuilder: $this->controllerContext->getUriBuilder()
                ),
            'frontendConfiguration' =>
                $this->frontendConfigurationProvider->getFrontendConfiguration(
                    actionRequest: $this->request,
                ),
            'nodeTypeGroupsAndRoles' =>
                $this->nodeTypeGroupsAndRolesProvider->getNodeTypeGroupsAndRoles(),
            'menu' =>
                $this->menuProvider->getMenu(
                    actionRequest: $this->request,
                ),
            'initialState' =>
                $this->initialStateProvider->getInitialState(
                    actionRequest: $this->request,
                    documentNode: $documentNode,
                    site: $siteNode,
                    user: $user,
                    focusTarget: $focusTarget,
                ),
        ]);
    }

    /**
     * Resolves the address of the site node the given site detection result points to.
     */
    protected function resolveSiteNodeAddress(
        ContentRepository $contentRepository,
        ContentGraphInterface $contentGraph,
        NodeAggregate $rootNodeAggregate,
        SiteDetectionResult $siteDetectionResult,
        WorkspaceName $workspaceName
    ): NodeAddress {
        $site = $this->siteRepository->findOneByNodeName($siteDetectionResult->siteNodeName);
        $defaultDimensionSpacePoint = $site?->getConfiguration()->defaultDimensionSpacePoint;

        $siteNodeAggregate = $contentGraph->findChildNodeAggregateByName(
            $rootNodeAggregate->nodeAggregateId,
            $siteDetectionResult->siteNodeName->toNodeName(),
        );

        if ($siteNodeAggregate === null) {
            throw new \RuntimeException(sprintf(
                'Site node aggregate named "%s" is missing in content repository "%s"',
                $siteDetectionResult->siteNodeName->value,
                $contentRepository->id->value,
            ), 1752861981);
        }

        if ($defaultDimensionSpacePoint && $siteNodeAggregate->coversDimensionSpacePoint($defaultDimensionSpacePoint)) {
            return NodeAddress::create(
                $siteDetectionResult->contentRepositoryId,
                $workspaceName,
                $defaultDimensionSpacePoint,
                $siteNodeAggregate->nodeAggregateId,
            );
        }

        $rootDimensionSpacePoints = DimensionSpacePointSet::fromArray($contentRepository->getVariationGraph()->getRootGeneralizations());
        // first, try to use any of the root dimension space points
        $eligibleDimensionSpacePoints = $rootDimensionSpacePoints->getIntersection(
            $siteNodeAggregate->coveredDimensionSpacePoints
        );
        // second, try any covered dimension space point
        if ($eligibleDimensionSpacePoints->isEmpty()) {
            $eligibleDimensionSpacePoints = $siteNodeAggregate->coveredDimensionSpacePoints;
        }

        $eligibleDimensionSpacePointsArray = $eligibleDimensionSpacePoints->points;
        $arbitraryEligibleDimensionSpacePoint = array_shift($eligibleDimensionSpacePointsArray);
        if ($arbitraryEligibleDimensionSpacePoint === null) {
            throw new \RuntimeException(sprintf(
                'Site node aggregate named "%s" is in content repository "%s" does not cover any dimension space points',
                $siteDetectionResult->siteNodeName->value,
                $contentRepository->id->value,
            ), 1752861984);
        }

        return NodeAddress::create(
            $siteDetectionResult->contentRepositoryId,
            $workspaceName,
            $arbitraryEligibleDimensionSpacePoint,
            $siteNodeAggregate->nodeAggregateId,
        );
    }

    /**
     * Resolves the document a content element belongs to, so that the element can be focused
     * within the content module.
     *
     * @param Node|null $node The content element or NULL if it could not be loaded at all
     */
    protected function resolveFocusTarget(ContentSubgraphInterface $subgraph, ?Node $node): ?FocusTarget
    {
        if ($node === null) {
            return null;
        }

        $documentNode = $subgraph->findClosestNode(
            $node->aggregateId,
            FindClosestNodeFilter::create(nodeTypes: NodeTypeNameFactory::NAME_DOCUMENT)
        );
        if ($documentNode === null) {
            return null;
        }

        return FocusTarget::forNode($node, NodeAddress::fromNode($documentNode));
    }

    /**
     * Whether the given node is a document node and therefore can be displayed on its own.
     */
    protected function isDocumentNode(ContentRepository $contentRepository, Node $node): bool
    {
        $nodeType = $contentRepository->getNodeTypeManager()->getNodeType($node->nodeTypeName);

        return $nodeType !== null && $nodeType->isOfType(NodeTypeNameFactory::NAME_DOCUMENT);
    }

    /**
     * @throws \Neos\Flow\Mvc\Exception\StopActionException
     */
    public function redirectToAction(string $node): void
    {
        $this->response->setHttpHeader('Cache-Control', [
            'no-cache',
            'no-store'
        ]);

        $nodeAddress = NodeAddress::fromJsonString($node);

        $contentRepository = $this->contentRepositoryRegistry->get($nodeAddress->contentRepositoryId);

        $nodeInstance = $contentRepository->getContentSubgraph(
            $nodeAddress->workspaceName,
            $nodeAddress->dimensionSpacePoint
        )->findNodeById($nodeAddress->aggregateId);

        $workspace = $contentRepository->findWorkspaceByName($nodeAddress->workspaceName);

        // we always want to redirect to the node in the base workspace unless we are on a root workspace in which case we stay on that (currently that will not happen)
        $nodeAddressInBaseWorkspace = NodeAddress::create(
            $nodeAddress->contentRepositoryId,
            $workspace->baseWorkspaceName ?? $nodeAddress->workspaceName,
            $nodeAddress->dimensionSpacePoint,
            $nodeAddress->aggregateId
        );

        $nodeUriBuilder = $this->nodeUriBuilderFactory->forActionRequest($this->request);

        $this->redirectToUri(
            !$nodeInstance || $nodeInstance->tags->contain(NeosSubtreeTag::disabled())
                ? $nodeUriBuilder->previewUriFor($nodeAddressInBaseWorkspace)
                : $nodeUriBuilder->uriFor($nodeAddressInBaseWorkspace)
        );
    }
}
