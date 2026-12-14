# Share Campaign Resources

**Created**: 2026-12-14

**Status**: Approved on 2026-12-14

## User Scenarios

### Copy a link to a resource

A player or GM opens a resource they can access and activates the “Copy link” icon button in the resource's existing header actions. The clipboard receives an absolute URL identifying that campaign and resource. Copying neither changes the current browser address nor grants access to the resource.

### Open a shared link

A recipient follows the link, including from a fresh browser tab. After the usual sign-in flow if needed, the app opens the referenced resource in the recipient's existing campaign workspace, as if they had selected the same resource there. A recipient with campaign write access enters the GM workspace; a recipient with read access only enters the player workspace.

The shared URL is an entry point, not the address of a resource page. After the workspace opens, the browser address bar shows the same workspace URL used today. Opening, switching, and closing resources within the workspace continue to work without changing that URL.

## Requirements

- **FR-001.** A resource in scope has one shareable URL independent of the sender's workspace mode or the section from which it was opened. Generate links as `/groups/{groupId}/resources?type={resourceType}&id={resourceId}`. Both query parameters are required and can appear in either order. The `resources` segment identifies a direct resource link; `type` identifies the kind of resource, not a workspace section. Use lowercase singular type names: `rule`, `item`, `skill`, `lore`, `location`, `organization`, and `character`.
- **FR-002.** Provide an icon button with the accessible name “Copy link” in the opened resource's existing header actions in both workspace modes. One activation copies the link without opening a menu or dialog. Report a clipboard failure without claiming the link was copied.
- **FR-003.** Open the referenced resource using the existing workspace behavior for that type and mode. Do not introduce a separate resource page or change workspace layout.
- **FR-004.** Apply existing campaign and resource access rules to the recipient. An invalid, deleted, or inaccessible target must not open another resource or expose protected data. Give the recipient an appropriate error without revealing protected details.

## Scope

The draft covers Reference entries (rules, item definitions, and skill definitions) and World entries (lore, locations, organizations, and characters listed in World). Both sections use the same resource link format. Character-specific inventory instances, administrative tools, new permissions, and backend or data contract changes are out of scope.

## Acceptance Criteria

1. A player or GM activates the copy icon on an accessible open resource. The clipboard contains a link to that exact resource after one activation, without a menu or dialog, and the sender's browser address is unchanged.
2. The same link opens the exact resource and its existing content in the player workspace for a read-only recipient and in the GM workspace for a recipient with write access, provided each can access the resource. The address bar shows the normal workspace URL for the selected mode. Opening the link while signed out preserves the intended destination through sign-in.
3. If the recipient cannot access the campaign or resource, or the link no longer resolves, no protected resource content is shown. The recipient receives an error rather than being shown an unrelated resource.
4. Opening the same resource from inside the workspace still behaves as before and leaves the workspace address unchanged.
