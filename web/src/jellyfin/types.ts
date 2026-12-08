/**
 * Request and response shapes come from `@jellyfin/sdk`'s type definitions
 * only: none of its runtime (axios) is bundled. ADR 0004.
 */
export type { AuthenticationResult } from '@jellyfin/sdk/lib/generated-client/models/authentication-result';
export type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto';
export type { BaseItemDtoQueryResult } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto-query-result';
export type { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind';
export type { CollectionType } from '@jellyfin/sdk/lib/generated-client/models/collection-type';
export type { PublicSystemInfo } from '@jellyfin/sdk/lib/generated-client/models/public-system-info';
export type { QuickConnectResult } from '@jellyfin/sdk/lib/generated-client/models/quick-connect-result';
export type { UserDto } from '@jellyfin/sdk/lib/generated-client/models/user-dto';
export type { MetadataEditorInfo } from '@jellyfin/sdk/lib/generated-client/models/metadata-editor-info';
export type { QueryFiltersLegacy } from '@jellyfin/sdk/lib/generated-client/models/query-filters-legacy';
