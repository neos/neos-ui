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

namespace Neos\Neos\Ui\Infrastructure\Neos;

use Neos\ContentRepository\Core\Dimension\ContentDimensionId;
use Neos\Neos\Domain\Model\SiteConfiguration;
use Neos\Neos\FrontendRouting\DimensionResolution\Resolver\UriPathResolver\Segments;
use Neos\Neos\FrontendRouting\DimensionResolution\Resolver\UriPathResolverFactory;

/**
 * The dimension values a site's frontend routing can resolve.
 *
 * All sites of a content repository share its dimensions, but a site only serves the values
 * its dimension resolver maps: a site whose UriPathResolver maps only "de" and "en" of the
 * language dimension has no URL for content in "fr". Other resolvers are not restricted.
 *
 * @internal
 */
final readonly class SiteDimensionValues
{
    /**
     * @param array<string,array<int,string>> $valuesByDimension mapped values per restricted dimension
     */
    private function __construct(
        private array $valuesByDimension
    ) {
    }

    public static function fromSiteConfiguration(SiteConfiguration $siteConfiguration): self
    {
        if ($siteConfiguration->contentDimensionResolverFactoryClassName !== UriPathResolverFactory::class) {
            return self::unrestricted();
        }

        $valuesByDimension = [];
        $segments = Segments::fromArray($siteConfiguration->contentDimensionResolverOptions['segments'] ?? []);
        foreach ($segments->segments as $segment) {
            foreach ($segment->uriPathSegmentMapping as $element) {
                $valuesByDimension[$segment->dimensionIdentifier->value][] = $element->dimensionValue->value;
            }
        }

        return new self($valuesByDimension);
    }

    public static function unrestricted(): self
    {
        return new self([]);
    }

    public function contains(ContentDimensionId $dimensionId, string $value): bool
    {
        return !isset($this->valuesByDimension[$dimensionId->value])
            || in_array($value, $this->valuesByDimension[$dimensionId->value], true);
    }
}
