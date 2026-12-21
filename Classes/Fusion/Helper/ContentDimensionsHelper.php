<?php
namespace Neos\Neos\Ui\Fusion\Helper;

/*
 * This file is part of the Neos.Neos.Ui package.
 *
 * (c) Contributors of the Neos Project - www.neos.io
 *
 * This package is Open Source Software. For the full copyright and license
 * information, please view the LICENSE file which was distributed with this
 * source code.
 */

use Neos\ContentRepository\Core\Dimension\ContentDimensionId;
use Neos\ContentRepository\Core\DimensionSpace\AbstractDimensionSpacePoint;
use Neos\ContentRepository\Core\DimensionSpace\DimensionSpacePoint;
use Neos\ContentRepository\Core\Projection\ContentGraph\Node;
use Neos\ContentRepositoryRegistry\ContentRepositoryRegistry;
use Neos\ContentRepository\Core\SharedModel\ContentRepository\ContentRepositoryId;
use Neos\Eel\ProtectedContextAwareInterface;
use Neos\Flow\Annotations as Flow;
use Neos\Neos\Domain\Repository\SiteRepository;
use Neos\Neos\Ui\Infrastructure\Neos\SiteDimensionValues;

/**
 * @internal implementation detail of the Neos Ui to build its initialState.
 *           only used in EEL for the configuration Neos.Neos.Ui.initialState.
 */
class ContentDimensionsHelper implements ProtectedContextAwareInterface
{
    /**
     * @Flow\Inject
     * @var ContentRepositoryRegistry
     */
    protected $contentRepositoryRegistry;

    #[Flow\Inject]
    protected SiteRepository $siteRepository;

    /**
     * @return array<string,array<string,mixed>> Dimensions indexed by name with presets indexed by name
     */
    public function contentDimensionsByName(ContentRepositoryId $contentRepositoryId): array
    {
        $contentDimensionSource = $this->contentRepositoryRegistry->get($contentRepositoryId)
            ->getContentDimensionSource();
        $dimensions = $contentDimensionSource->getContentDimensionsOrderedByPriority();

        $result = [];
        foreach ($dimensions as $dimension) {
            $result[$dimension->id->value] = [
                'label' => $dimension->getConfigurationValue('label'),
                'icon' => $dimension->getConfigurationValue('icon'),

                # TODO 'default' => $dimension->defaultValue->value,
                # TODO 'defaultPreset' => $dimension->defaultValue->value,
                'presets' => []
            ];

            foreach ($dimension->values as $value) {
                // TODO: make certain values hidable
                $result[$dimension->id->value]['presets'][$value->value] = [
                    // TODO: name, uriSegment!
                    'values' => [$value->value],
                    'label' => $value->getConfigurationValue('label'),
                    'group' => $value->getConfigurationValue('group'),
                ];
            }
        }
        return $result;
    }

    /**
     * The presets the dimension switcher offers: for each dimension, the values that, combined
     * with the other dimension values of the given point, form a dimension space point the
     * content repository allows, and that the site's frontend routing can resolve. All sites of
     * a content repository share its dimensions, but each site only routes some of their values.
     *
     * @param DimensionSpacePoint $dimensions Dimension values indexed by dimension name
     * @param Node|null $site The site node; without it, values are not restricted by site
     * @return array<string,array<int,string>>|object Allowed preset names for the given dimension combination indexed by dimension name
     */
    public function allowedPresetsByName(DimensionSpacePoint $dimensions, ContentRepositoryId $contentRepositoryId, ?Node $site = null): array|object
    {
        $contentRepository = $this->contentRepositoryRegistry->get($contentRepositoryId);
        $contentDimensionSource = $contentRepository->getContentDimensionSource();
        $allowedSubSpace = $contentRepository->getVariationGraph()->getDimensionSpacePoints();
        $siteDimensionValues = $site !== null ? $this->siteDimensionValues($site) : SiteDimensionValues::unrestricted();

        $allowedPresets = [];
        foreach ($dimensions->coordinates as $dimensionName => $dimensionValue) {
            $dimension = $contentDimensionSource->getDimension(new ContentDimensionId($dimensionName));
            if (is_null($dimension) || $dimension->getValue($dimensionValue) === null) {
                continue;
            }
            $allowedPresets[$dimensionName] = [];
            foreach ($dimension->values as $value) {
                if (
                    $siteDimensionValues->contains($dimension->id, $value->value)
                    && $allowedSubSpace->contains($dimensions->vary($dimension->id, $value->value))
                ) {
                    $allowedPresets[$dimensionName][] = $value->value;
                }
            }
        }

        /** empty arrays must be rendered as `{}` in json for our client code to work */
        return $allowedPresets === [] ? new \stdClass() : $allowedPresets;
    }

    private function siteDimensionValues(Node $site): SiteDimensionValues
    {
        $siteEntity = $site->name !== null ? $this->siteRepository->findOneByNodeName($site->name->value) : null;
        if ($siteEntity === null) {
            return SiteDimensionValues::unrestricted();
        }

        return SiteDimensionValues::fromSiteConfiguration($siteEntity->getConfiguration());
    }

    /** @return array<string,array<int,string>> */
    public function dimensionSpacePointArray(AbstractDimensionSpacePoint $dimensionSpacePoint): array
    {
        return $dimensionSpacePoint->toLegacyDimensionArray();
    }

    /**
     * @param string $methodName
     * @return boolean
     */
    public function allowsCallOfMethod($methodName)
    {
        return true;
    }
}
