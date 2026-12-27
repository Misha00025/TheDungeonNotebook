import React, { forwardRef } from 'react';
import type { CheckboxProps, InputProps, SearchBarProps, SelectProps, TextareaProps } from '@tdn/shared';
import {
  ActionRow as SdkActionRow, Badge as SdkBadge, Button as SdkButton, Checkbox as SdkCheckbox,
  ClampedText as SdkClampedText, DataTable as SdkDataTable, DataTableActions as SdkDataTableActions,
  DataTableCell as SdkDataTableCell, DataTableControl as SdkDataTableControl,
  DataTableNote as SdkDataTableNote, DataTableRow as SdkDataTableRow,
  DataTableRowAction as SdkDataTableRowAction, DataTableStack as SdkDataTableStack,
    DisclosureListItem as SdkDisclosureListItem, Card as SdkCard, ObjectSummary as SdkObjectSummary,
    ParameterValue as SdkParameterValue,
   Field as SdkField, FieldFeedback as SdkFieldFeedback,
  FieldSet as SdkFieldSet, IconButton as SdkIconButton, Input as SdkInput, List as SdkList,
  ListItem as SdkListItem, MarkdownEditor as SdkMarkdownEditor, MarkdownViewer as SdkMarkdownViewer,
  ModalPortal as SdkModalPortal, Notification as SdkNotification, PageHeader as SdkPageHeader,
  Panel as SdkPanel, SearchBar as SdkSearchBar, Section as SdkSection, Select as SdkSelect,
  StatePanel as SdkStatePanel, Textarea as SdkTextarea, ToolbarLayout as SdkToolbarLayout, UiIcon as SdkUiIcon,
  Accordion as SdkAccordion, DropdownMenu as SdkDropdownMenu, SummaryField as SdkSummaryField,
  DocumentView as SdkDocumentView,
    NamedParameters as SdkNamedParameters,
    ToolBar as SdkToolBar, FormattedText as SdkFormattedText, NumericStepper as SdkNumericStepper, Text as SdkText,
    SearchableCardList as SdkSearchableCardList,
    ProgressBar as SdkProgressBar, Statistic as SdkStatistic, TabBar as SdkTabBar, Tooltip as SdkTooltip,
} from '@tdn/shared';
import styles from './CharacterSheetControls.module.css';

type Props<T extends React.ElementType> = React.ComponentProps<T>;

export const ActionRow = (props: Props<typeof SdkActionRow>) => <SdkActionRow {...props} />;
export const Badge = (props: Props<typeof SdkBadge>) => <SdkBadge {...props} />;
export const Button = forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<typeof SdkButton>>(
  (props, ref) => <SdkButton {...props} ref={ref} />,
);
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>((props, ref) => <SdkCheckbox {...props} ref={ref} />);
export const ClampedText = (props: Props<typeof SdkClampedText>) => <SdkClampedText {...props} />;
export const DataTable = (props: Props<typeof SdkDataTable>) => <SdkDataTable {...props} />;
export const DataTableActions = forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof SdkDataTableActions>>(
  (props, ref) => <SdkDataTableActions {...props} ref={ref} />,
);
export const DataTableCell = forwardRef<HTMLTableCellElement, React.ComponentPropsWithoutRef<typeof SdkDataTableCell>>(
  (props, ref) => <SdkDataTableCell {...props} ref={ref} />,
);
export const DataTableControl = forwardRef<HTMLSpanElement, React.ComponentPropsWithoutRef<typeof SdkDataTableControl>>(
  (props, ref) => <SdkDataTableControl {...props} ref={ref} />,
);
export const DataTableNote = forwardRef<HTMLElement, React.ComponentPropsWithoutRef<typeof SdkDataTableNote>>(
  (props, ref) => <SdkDataTableNote {...props} ref={ref} />,
);
export const DataTableRow = forwardRef<HTMLTableRowElement, React.ComponentPropsWithoutRef<typeof SdkDataTableRow>>(
  (props, ref) => <SdkDataTableRow {...props} ref={ref} />,
);
export const DataTableRowAction = forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<typeof SdkDataTableRowAction>>(
  (props, ref) => <SdkDataTableRowAction {...props} ref={ref} />,
);
export const DataTableStack = forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof SdkDataTableStack>>(
  (props, ref) => <SdkDataTableStack {...props} ref={ref} />,
);
export const DisclosureListItem = (props: Props<typeof SdkDisclosureListItem>) => <SdkDisclosureListItem {...props} />;
export const Card = (props: Props<typeof SdkCard>) => <SdkCard {...props} />;
export const SearchableCardList = (props: Props<typeof SdkSearchableCardList>) => <SdkSearchableCardList {...props} />;
export const ParameterValue = (props: Props<typeof SdkParameterValue>) => <SdkParameterValue {...props} />;
export const ObjectSummary = (props: Props<typeof SdkObjectSummary>) => <SdkObjectSummary {...props} />;
export const ToolBar = (props: Props<typeof SdkToolBar>) => <SdkToolBar {...props} />;
export const Text = (props: Props<typeof SdkText>) => <SdkText {...props} />;
export const SummaryField = (props: Props<typeof SdkSummaryField>) => <SdkSummaryField {...props} />;
export const Field = (props: Props<typeof SdkField>) => <SdkField {...props} />;
export const FieldFeedback = (props: Props<typeof SdkFieldFeedback>) => <SdkFieldFeedback {...props} />;
export const FieldSet = forwardRef<HTMLFieldSetElement, React.ComponentPropsWithoutRef<typeof SdkFieldSet>>(
  (props, ref) => <SdkFieldSet {...props} ref={ref} />,
);
export const IconButton = (props: Props<typeof SdkIconButton>) => <SdkIconButton {...props} />;
export const Input = forwardRef<HTMLInputElement, InputProps>((props, ref) => <SdkInput {...props} ref={ref} />);
export const List = (props: Props<typeof SdkList>) => <SdkList {...props} />;
export const ListItem = (props: Props<typeof SdkListItem>) => <SdkListItem {...props} />;
export const MarkdownEditor = (props: Props<typeof SdkMarkdownEditor>) => <SdkMarkdownEditor {...props} />;
export const MarkdownViewer = (props: Props<typeof SdkMarkdownViewer>) => <SdkMarkdownViewer {...props} />;
export const FormattedText = (props: Props<typeof SdkFormattedText>) => <SdkFormattedText {...props} />;
export const NumericStepper = (props: Props<typeof SdkNumericStepper>) => <SdkNumericStepper {...props} />;
export const ModalPortal = (props: Props<typeof SdkModalPortal>) => <SdkModalPortal {...props} />;
export const Notification = (props: Props<typeof SdkNotification>) => <SdkNotification {...props} />;
export const PageHeader = (props: Props<typeof SdkPageHeader>) => <SdkPageHeader {...props} />;
export const Panel = (props: Props<typeof SdkPanel>) => <SdkPanel {...props} />;
export const SearchBar = (props: SearchBarProps) => <SdkSearchBar {...props} />;
export const Section = (props: Props<typeof SdkSection>) => <SdkSection {...props} />;
export const Select = forwardRef<HTMLSelectElement, SelectProps>((props, ref) => <SdkSelect {...props} ref={ref} />);
export const StatePanel = (props: Props<typeof SdkStatePanel>) => <SdkStatePanel {...props} />;
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>((props, ref) => <SdkTextarea {...props} ref={ref} />);
export const ToolbarLayout = (props: Props<typeof SdkToolbarLayout>) => <SdkToolbarLayout {...props} />;
export const UiIcon = (props: Props<typeof SdkUiIcon>) => <SdkUiIcon {...props} />;
export const Accordion = (props: Props<typeof SdkAccordion>) => <SdkAccordion {...props} />;
export const DocumentView = ({ sheetFocusStyle = false, ...props }: Props<typeof SdkDocumentView> & { sheetFocusStyle?: boolean }) => <SdkDocumentView
  {...props}
  textControlClassName={sheetFocusStyle ? styles.focusUnderline : props.textControlClassName}
  checkboxClassName={sheetFocusStyle ? styles.checkboxFocusUnderline : props.checkboxClassName}
/>;
export const NamedParameters = ({ sheetFocusStyle = false, ...props }: Props<typeof SdkNamedParameters> & { sheetFocusStyle?: boolean }) => <SdkNamedParameters
  {...props}
  textControlClassName={sheetFocusStyle ? styles.focusUnderline : props.textControlClassName}
  checkboxClassName={sheetFocusStyle ? styles.checkboxFocusUnderline : props.checkboxClassName}
/>;
export { ConfirmationDialog } from './ConfirmationDialog';
export type { ConfirmationDialogProps } from './ConfirmationDialog';
export const DropdownMenu = (props: Props<typeof SdkDropdownMenu>) => <SdkDropdownMenu {...props} />;
export const ProgressBar = (props: Props<typeof SdkProgressBar>) => <SdkProgressBar {...props} />;
export const Statistic = (props: Props<typeof SdkStatistic>) => <SdkStatistic {...props} />;
export const TabBar = (props: Props<typeof SdkTabBar>) => <SdkTabBar {...props} />;
export const Tooltip = (props: Props<typeof SdkTooltip>) => <SdkTooltip {...props} />;

export const SheetInput = forwardRef<HTMLInputElement, InputProps>((props, ref) =>
  <Input {...props} ref={ref} className={[props.className, styles.focusUnderline].filter(Boolean).join(' ')} />);
export const SheetTextarea = forwardRef<HTMLTextAreaElement, TextareaProps>((props, ref) =>
  <Textarea {...props} ref={ref} />);
export const SheetSelect = forwardRef<HTMLSelectElement, SelectProps>((props, ref) =>
  <Select {...props} ref={ref} className={[props.className, styles.focusUnderline].filter(Boolean).join(' ')} />);
export const SheetCheckbox = forwardRef<HTMLInputElement, CheckboxProps>((props, ref) =>
  <Checkbox {...props} ref={ref} className={[props.className, styles.checkboxFocusUnderline].filter(Boolean).join(' ')} />);

export const SheetSearchBar: React.FC<SearchBarProps> = props =>
  <SearchBar {...props} inputProps={{
    ...props.inputProps,
    className: [props.inputProps?.className, styles.focusUnderline].filter(Boolean).join(' ') || undefined,
  }} />;
