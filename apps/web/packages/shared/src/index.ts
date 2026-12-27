// @tdn/shared — общий код, не зависящий от домена.
// Публичный API пакета (barrel). Подключается через алиас @tdn/shared → packages/shared/src.

// --- auth ---
export { AuthProvider, useAuth, RemoteAuthProvider, AuthContext } from './auth/AuthContext';
export type { AuthContextType } from './auth/AuthContext';
export { makeAuthenticatedRequest, setAuthenticatedRequest, userAPI, userSettingsAPI } from './auth/api';
export { createBffClient, BffRequestError } from './auth/bffClient';
export type { AuthenticatedRequest, BffSession } from './auth/bffClient';
export type {
  WhoAmIResponse,
  UserProfile,
  CreateProfileRequest,
} from './auth/types';
export type { UserSettingsValue, UserSettingsResponse } from './auth/userSettings';

// --- theme ---
export { ThemeProvider, useTheme, PRESET_COLORS, getEditorColorMode } from './theme/ThemeContext';
export type { ThemeConfig, PresetTheme, CustomColors } from './theme/types';
export { DEFAULT_THEME, PRESET_LABELS } from './theme/types';
export {
  hexToRgb,
  rgbToHex,
  blendHex,
  darkenHex,
  lightenHex,
  isLight,
  computeBgSecondary,
  computeTextSecondary,
  computeBorderColor,
  computeDangerColor,
  computeTextOnAccent,
  computeTextShadow,
  computeProgressFrom,
  computeProgressTo,
} from './theme/color';

// --- ui ---
export { useDragDrop } from './ui/hooks/useDragDrop';
export type {
  DragDropPreview,
  DragDropTargetId,
  DragDropTargetHandlers,
  UseDragDropOptions,
} from './ui/hooks/useDragDrop';
export { default as PageLayout } from './ui/PageLayout/PageLayout';
export type { PageLayoutProps } from './ui/PageLayout/PageLayout';
export { default as Tooltip } from './ui/Tooltip/Tooltip';
export type { TooltipProps } from './ui/Tooltip/Tooltip';
export { Slider } from './ui/Slider/Slider';
export type { SliderProps } from './ui/Slider/Slider';
export { default as PageHeader } from './ui/PageLayout/PageHeader';
export type { PageHeaderProps } from './ui/PageLayout/PageHeader';
export { default as Avatar } from './ui/Avatar/Avatar';
export type { AvatarProps } from './ui/Avatar/Avatar';
export { Divider } from './ui/Divider/Divider';
export type { DividerProps } from './ui/Divider/Divider';
export { Spinner } from './ui/Spinner/Spinner';
export type { SpinnerProps } from './ui/Spinner/Spinner';
export { ProgressBar } from './ui/ProgressBar/ProgressBar';
export type { Props as ProgressBarProps } from './ui/ProgressBar/ProgressBar';
export { Skeleton } from './ui/Skeleton/Skeleton';
export type { SkeletonProps } from './ui/Skeleton/Skeleton';
export { default as Breadcrumbs } from './ui/PageLayout/Breadcrumbs';
export type { BreadcrumbItem } from './ui/PageLayout/Breadcrumbs';
export { default as TabBar } from './ui/PageLayout/TabBar';
export type { TabItem, TabBarProps, ControlledTabItem, ControlledTabBarProps } from './ui/PageLayout/TabBar';
export { default as AdaptiveLayout } from './ui/AdaptiveLayout/AdaptiveLayout';
export type { AdaptiveLayoutProps } from './ui/AdaptiveLayout/AdaptiveLayout';
export { default as GlobalSidebar } from './ui/GlobalSidebar/GlobalSidebar';
export { SidebarProvider, useSidebar } from './ui/SidebarContext';
export type { NavItem } from './ui/navigation';
export { default as IconButton } from './ui/Buttons/IconButton/IconButton';
export type { IconType, IconButtonProps } from './ui/Buttons/IconButton/IconButton';
export { UiIcon } from './ui/Buttons/IconButton/IconButton';
export { default as Button } from './ui/Buttons/Button';
export type { ButtonProps, ButtonVariant } from './ui/Buttons/Button';
export { default as DragHandle } from './ui/Buttons/DragHandle';
export type { DragHandleProps } from './ui/Buttons/DragHandle';
export { default as LinkButton } from './ui/Buttons/LinkButton';
export type { LinkButtonProps } from './ui/Buttons/LinkButton';
export { default as Panel, Badge } from './ui/Panel/Panel';
export type { PanelProps } from './ui/Panel/Panel';
export { default as PanelHeader } from './ui/Panel/PanelHeader';
export type { PanelHeaderProps } from './ui/Panel/PanelHeader';
export { default as CardPanel } from './ui/Panel/CardPanel';
export type { CardPanelProps } from './ui/Panel/CardPanel';
export { EntityCard } from './ui/Panel/EntityCard';
export type { EntityCardProps } from './ui/Panel/EntityCard';
export { default as DataTable } from './ui/DataTable/DataTable';
export { DataTableCell, DataTableRow, DataTableRowAction, DataTableControl, DataTableActions, DataTableNote, DataTableStack } from './ui/DataTable/DataTable';
export type { DataTableProps, DataTableCellProps, DataTableRowProps, DataTableRowActionProps, DataTableControlProps, DataTableActionsProps, DataTableNoteProps, DataTableStackProps } from './ui/DataTable/DataTable';
export { default as Statistic } from './ui/Statistic/Statistic';
export type { StatisticProps } from './ui/Statistic/Statistic';
export { default as Field } from './ui/Form/Field';
export type { FieldProps } from './ui/Form/Field';
export { default as FieldFeedback } from './ui/Form/FieldFeedback';
export type { FieldFeedbackProps, FieldFeedbackControlProps } from './ui/Form/FieldFeedback';
export { default as Checkbox } from './ui/Form/Checkbox';
export type { CheckboxProps } from './ui/Form/Checkbox';
export { RadioGroup } from './ui/RadioGroup/RadioGroup';
export type { RadioGroupProps } from './ui/RadioGroup/RadioGroup';
export { SegmentedControl } from './ui/SegmentedControl/SegmentedControl';
export type { SegmentedControlProps } from './ui/SegmentedControl/SegmentedControl';
export { Switch } from './ui/Switch/Switch';
export type { SwitchProps } from './ui/Switch/Switch';
export { default as FieldSet } from './ui/Form/FieldSet';
export type { FieldSetProps } from './ui/Form/FieldSet';
export { default as TypedValueChoices } from './ui/Form/TypedValueChoices';
export type { TypedValueChoice, TypedValueChoicesProps } from './ui/Form/TypedValueChoices';
export { default as FormGrid } from './ui/Form/FormGrid';
export type { FormGridProps } from './ui/Form/FormGrid';
export { default as Input } from './ui/Form/Input';
export type { FormControlVariant, InputProps } from './ui/Form/Input';
export { default as NumberInput } from './ui/Form/NumberInput';
export type { NumberInputProps } from './ui/Form/NumberInput';
export { default as NumericStepper } from './ui/Form/NumericStepper';
export type { NumericStepperProps } from './ui/Form/NumericStepper';
export { default as FileInput } from './ui/Form/FileInput';
export type { FileInputProps } from './ui/Form/FileInput';
export { default as Select } from './ui/Form/Select';
export type { SelectOption, CustomSelectProps, SelectProps } from './ui/Form/Select';
export { default as Combobox } from './ui/Form/Combobox';
export type { ComboboxProps } from './ui/Form/Combobox';
export { default as Textarea } from './ui/Form/Textarea';
export type { TextareaProps } from './ui/Form/Textarea';
export { default as MarkdownEditor } from './ui/Markdown/MarkdownEditor';
export type { MarkdownEditorProps } from './ui/Markdown/MarkdownEditor';
export { default as MarkdownViewer } from './ui/Markdown/MarkdownViewer';
export type { MarkdownViewerProps } from './ui/Markdown/MarkdownViewer';
export { default as FormattedText } from './ui/Markdown/FormattedText';
export type { FormattedTextProps } from './ui/Markdown/FormattedText';
export { default as ThemeToggle } from './ui/Buttons/ThemeToggle/ThemeToggle';
export { default as ModalPortal } from './ui/ModalPortal/ModalPortal';
export type { ModalPortalProps } from './ui/ModalPortal/ModalPortal';
export { FullscreenEditor } from './ui/ModalPortal/FullscreenEditor';
export type { FullscreenEditorProps } from './ui/ModalPortal/FullscreenEditor';
export { BottomSheet } from './ui/ModalPortal/BottomSheet';
export type { BottomSheetProps } from './ui/ModalPortal/BottomSheet';
export { ConfirmationDialog } from './ui/ModalPortal/ConfirmationDialog';
export type { ConfirmationDialogProps } from './ui/ModalPortal/ConfirmationDialog';
export { Drawer } from './ui/ModalPortal/Drawer';
export type { DrawerProps } from './ui/ModalPortal/Drawer';
export { Popover } from './ui/Popover/Popover';
export type { PopoverProps } from './ui/Popover/Popover';
export { default as SearchBar } from './ui/Search/SearchBar';
export type { SearchBarProps } from './ui/Search/SearchBar';
export { default as CollapsibleGroup } from './ui/CollapsibleGroup/CollapsibleGroup';
export { default as DropdownMenu } from './ui/DropdownMenu/DropdownMenu';
export type { MenuItem, DropdownMenuProps } from './ui/DropdownMenu/DropdownMenu';
export { default as ContextMenu } from './ui/DropdownMenu/ContextMenu';
export type { ContextMenuProps } from './ui/DropdownMenu/ContextMenu';
export { default as EvaluatedInput } from './ui/EvaluatedInput/EvaluatedInput';
export { default as List } from './ui/List/List';
export type { ListProps, ListGroup } from './ui/List/List';
export { default as ListItem } from './ui/List/ListItem';
export type { ListItemProps } from './ui/List/ListItem';
export { default as DisclosureListItem } from './ui/List/DisclosureListItem';
export type { DisclosureListItemProps, DisclosureListItemTag } from './ui/List/DisclosureListItem';
export { default as ObjectSummary } from './ui/List/ObjectSummary';
export type { ObjectSummaryProps } from './ui/List/ObjectSummary';
export { default as EditableField } from './ui/Document/EditableField';
export type { EditableFieldProps, EditableFieldState } from './ui/Document/EditableField';
export { default as NamedParameters } from './ui/Document/NamedParameters';
export type { NamedParametersProps, NamedParameterCellModel, NamedParameterField, NamedParameterRecord } from './ui/Document/NamedParameters';
export { default as HierarchicalParameters } from './ui/Document/HierarchicalParameters';
export type { HierarchicalParametersProps, HierarchicalParameterNode } from './ui/Document/HierarchicalParameters';
export { useRecordMove } from './ui/Document/useRecordMove';
export type { RecordMoveModel, RecordMoveTarget, RecordMove, RecordMoveHandleProps, RecordMoveTargetProps } from './ui/Document/useRecordMove';
export { default as ParameterHeader } from './ui/Document/ParameterHeader';
export type { ParameterHeaderProps } from './ui/Document/ParameterHeader';
export { default as ParameterRecord } from './ui/Document/ParameterRecord';
export type { ParameterRecordProps } from './ui/Document/ParameterRecord';
export { default as ServiceParameters } from './ui/Document/ServiceParameters';
export type { ServiceParametersProps, ServiceParameterField } from './ui/Document/ServiceParameters';
export { default as DocumentView } from './ui/Document/DocumentView';
export type { DocumentModel, DocumentParameterGroup, DocumentServiceField, DocumentViewProps, FormattedTextModel } from './ui/Document/DocumentView';
export type { ObjectSummaryModel, ReadObjectSummaryModel, ReadObjectSummaryField } from './ui/List/ObjectSummaryModel';
export { default as SummaryField } from './ui/List/SummaryField';
export type { SummaryFieldProps, SummaryFieldState } from './ui/List/SummaryField';
export { default as Card } from './ui/List/Card';
export type { CardProps } from './ui/List/Card';
export { default as CardList } from './ui/List/CardList';
export type { CardListProps } from './ui/List/CardList';
export { default as SearchableCardList } from './ui/List/SearchableCardList';
export type { SearchableCardListProps } from './ui/List/SearchableCardList';
export type { CollectionViewModel, CollectionViewState, CollectionEntry, CollectionEntryValue, CollectionOpen, SearchModel, FeedbackModel } from './ui/List/CollectionViewModel';
export { default as SearchToolbar } from './ui/Search/SearchToolbar';
export { SearchToolbarFrame } from './ui/Search/SearchToolbar';
export type { SearchToolbarProps, SearchToolbarFrameProps } from './ui/Search/SearchToolbar';
export { default as ParameterValue } from './ui/List/ParameterValue';
export type { ParameterValueProps, ParameterValueModel, ParameterValueRecoveryAction } from './ui/List/ParameterValue';
export { default as Text } from './ui/List/Text';
export type { TextProps } from './ui/List/Text';
export { default as Tags } from './ui/List/Tags';
export type { TagsProps, TagSet, TagItem, AuthoredTagRow } from './ui/List/Tags';
export { default as ToolBar, SaveTool, CancelTool, EditTool, DeleteTool } from './ui/List/Tools/ToolBar';
export type { ToolBarProps, ToolOptions } from './ui/List/Tools/ToolBar';
export { default as ToolMenu } from './ui/List/Tools/ToolMenu';
export type { ToolMenuProps } from './ui/List/Tools/ToolMenu';
export type { Tool, Tools, ToggleTool } from './ui/List/ToolModel';
export { default as NavigationListItem } from './ui/List/NavigationListItem';
export type { NavigationListItemProps, NavigationListItemTag } from './ui/List/NavigationListItem';
export { default as EntityListItem } from './ui/List/EntityListItem';
export type { EntityListItemProps } from './ui/List/EntityListItem';
export { default as EntityReference } from './ui/List/EntityReference';
export type { EntityReferenceProps } from './ui/List/EntityReference';
export { default as ClampedText } from './ui/ClampedText/ClampedText';
export type { ClampedTextProps } from './ui/ClampedText/ClampedText';
export { default as PersonalizeModal } from './ui/PersonalizeModal/PersonalizeModal';
export { default as WorkspaceLayout } from './ui/WorkspaceLayout/WorkspaceLayout';
export type { WorkspaceLayoutProps } from './ui/WorkspaceLayout/WorkspaceLayout';
export { default as SectionNav } from './ui/SectionNav/SectionNav';
export type { SectionNavProps, SectionNavItem } from './ui/SectionNav/SectionNav';
export { default as NavigatorPanel } from './ui/NavigatorPanel/NavigatorPanel';
export type { NavigatorPanelProps } from './ui/NavigatorPanel/NavigatorPanel';
export { NavigationTree } from './ui/NavigatorPanel/NavigationTree';
export type { NavigationTreeProps, NavigationTreeNode } from './ui/NavigatorPanel/NavigationTree';
export { default as Tree } from './ui/NavigatorPanel/Tree';
export type { TreeProps } from './ui/NavigatorPanel/Tree';
export { default as SearchableTree } from './ui/NavigatorPanel/SearchableTree';
export type { SearchableTreeProps } from './ui/NavigatorPanel/SearchableTree';
export { default as BottomNavigation } from './ui/BottomNavigation/BottomNavigation';
export type { BottomNavigationProps, BottomNavigationItem } from './ui/BottomNavigation/BottomNavigation';
export { default as NavigationIcon } from './ui/NavigationIcon/NavigationIcon';
export type { NavigationIconName, NavigationIconProps } from './ui/NavigationIcon/NavigationIcon';
export { default as ActionRow } from './ui/Composition/ActionRow';
export type { ActionRowProps } from './ui/Composition/ActionRow';
export { default as ToolbarLayout } from './ui/Composition/Toolbar';
export type { ToolbarLayoutProps } from './ui/Composition/Toolbar';
export { default as Accordion } from './ui/Composition/Accordion';
export type { AccordionProps } from './ui/Composition/Accordion';
export { PropertyList } from './ui/Composition/PropertyList';
export type { PropertyListProps, PropertyListItem } from './ui/Composition/PropertyList';
export { Section } from './ui/Composition/Section';
export type { SectionProps } from './ui/Composition/Section';
export { Splitter } from './ui/Composition/Splitter';
export type { SplitterProps } from './ui/Composition/Splitter';
export { Inspector } from './ui/Composition/Inspector';
export type { InspectorProps, InspectorGroup } from './ui/Composition/Inspector';
export { ComponentPalette } from './ui/Composition/ComponentPalette';
export type { ComponentPaletteProps, ComponentPaletteGroup } from './ui/Composition/ComponentPalette';
export { EditorHierarchy } from './ui/Composition/EditorHierarchy';
export type { EditorHierarchyProps } from './ui/Composition/EditorHierarchy';
export { PreviewCanvas, PreviewCanvasMarker } from './ui/Composition/PreviewCanvas';
export type { PreviewCanvasProps } from './ui/Composition/PreviewCanvas';
export { WorkspaceTab } from './ui/WorkspaceTab/WorkspaceTab';
export type { WorkspaceTabProps } from './ui/WorkspaceTab/WorkspaceTab';
export { OpenMaterialsList } from './ui/WorkspaceTab/OpenMaterialsList';
export type { OpenMaterialsListProps, OpenMaterialItem } from './ui/WorkspaceTab/OpenMaterialsList';
export { DockTarget } from './ui/WorkspaceTab/DockTarget';
export type { DockTargetProps, DockPlacement } from './ui/WorkspaceTab/DockTarget';
export { default as StatePanel } from './ui/StatePanel/StatePanel';
export type { StatePanelProps } from './ui/StatePanel/StatePanel';
export { InlineAlert } from './ui/StatePanel/InlineAlert';
export type { InlineAlertProps } from './ui/StatePanel/InlineAlert';
export { default as Notification } from './ui/Notification/Notification';
export type { NotificationKind, NotificationProps } from './ui/Notification/Notification';

// --- utils ---
export { evaluateExpression } from './utils/evaluateExpression';
export { generateKey } from './utils/generateKey';
export { storage } from './utils/storage';

// --- config ---
export { loadConfig, getConfig, setConfig, getApiBase, setApiBase, joinApiUrl } from './config';
export type { AppConfig } from './config';
export type { HubNavigationGuard, HubRemoteProps } from './auth/AuthContext';
export { names } from './config/names';
export type { NamesConfig } from './config/names';
