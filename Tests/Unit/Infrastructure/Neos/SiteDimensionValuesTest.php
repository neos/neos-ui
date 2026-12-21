<?php
declare(strict_types=1);

namespace Neos\Neos\Ui\Tests\Unit\Infrastructure\Neos;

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
use Neos\Flow\Tests\UnitTestCase;
use Neos\Neos\Domain\Model\SiteConfiguration;
use Neos\Neos\FrontendRouting\DimensionResolution\Resolver\AutoUriPathResolverFactory;
use Neos\Neos\FrontendRouting\DimensionResolution\Resolver\UriPathResolverFactory;
use Neos\Neos\Ui\Infrastructure\Neos\SiteDimensionValues;
use PHPUnit\Framework\Attributes\Test;

final class SiteDimensionValuesTest extends UnitTestCase
{
    /**
     * @param array<string,mixed> $resolverOptions
     */
    private static function siteConfiguration(string $resolverFactoryClassName, array $resolverOptions): SiteConfiguration
    {
        return SiteConfiguration::fromArray([
            'contentRepository' => 'default',
            'contentDimensions' => [
                'resolver' => [
                    'factoryClassName' => $resolverFactoryClassName,
                    'options' => $resolverOptions,
                ],
            ],
        ]);
    }

    #[Test]
    public function uriPathResolverRestrictsADimensionToItsMappedValues(): void
    {
        $values = SiteDimensionValues::fromSiteConfiguration(self::siteConfiguration(UriPathResolverFactory::class, [
            'segments' => [
                ['dimensionIdentifier' => 'language', 'dimensionValueMapping' => ['de' => '', 'en' => 'en']],
            ],
        ]));

        self::assertTrue($values->contains(new ContentDimensionId('language'), 'de'));
        self::assertTrue($values->contains(new ContentDimensionId('language'), 'en'));
        self::assertFalse($values->contains(new ContentDimensionId('language'), 'fr'));
    }

    #[Test]
    public function uriPathResolverLeavesDimensionsWithoutSegmentUnrestricted(): void
    {
        $values = SiteDimensionValues::fromSiteConfiguration(self::siteConfiguration(UriPathResolverFactory::class, [
            'segments' => [
                ['dimensionIdentifier' => 'language', 'dimensionValueMapping' => ['de' => '']],
            ],
        ]));

        self::assertTrue($values->contains(new ContentDimensionId('market'), 'eu'));
    }

    #[Test]
    public function uriPathResolverRestrictsEverySegmentOnItsOwn(): void
    {
        $values = SiteDimensionValues::fromSiteConfiguration(self::siteConfiguration(UriPathResolverFactory::class, [
            'segments' => [
                ['dimensionIdentifier' => 'market', 'dimensionValueMapping' => ['eu' => 'eu']],
                ['dimensionIdentifier' => 'language', 'dimensionValueMapping' => ['de' => 'de', 'en' => 'en']],
            ],
        ]));

        self::assertTrue($values->contains(new ContentDimensionId('market'), 'eu'));
        self::assertFalse($values->contains(new ContentDimensionId('market'), 'us'));
        self::assertTrue($values->contains(new ContentDimensionId('language'), 'en'));
        self::assertFalse($values->contains(new ContentDimensionId('language'), 'fr'));
    }

    #[Test]
    public function otherResolversAreUnrestricted(): void
    {
        $values = SiteDimensionValues::fromSiteConfiguration(self::siteConfiguration(AutoUriPathResolverFactory::class, []));

        self::assertTrue($values->contains(new ContentDimensionId('language'), 'fr'));
    }

    #[Test]
    public function unrestrictedContainsEveryValue(): void
    {
        self::assertTrue(SiteDimensionValues::unrestricted()->contains(new ContentDimensionId('language'), 'fr'));
    }
}
