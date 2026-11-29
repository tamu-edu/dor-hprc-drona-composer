import React, { Suspense } from "react";
import Text from "./Text";
import Select from "./Select";
import Number from "./Number";
import Checkbox from "./Checkbox";
import RowContainer from "./RowContainer";
import { CollapsibleRowContainer, CollapsibleColContainer } from "./CollapsibleContainer";
import RadioGroup from "./RadioGroup";
import Picker from "./Picker";
import Uploader from "./Uploader";
import Time from "./Time";
import Module from "./Module";
import Unit from "./Unit";
import UnknownElement from "./UnknownElement";
import DynamicSelect from "./DynamicSelect";
import DynamicTable from "./DynamicTable";
import TextArea from "./TextArea";
import CodeEditor from "./CodeEditor";
import StaticText from "./StaticText";
import Hidden from "./Hidden";
import AutocompleteSelect from "./AutocompleteSelect";
import DragDropContainer from "./DragDropContainer";
import JobNameLocation from "./JobNameLocation";
import DynamicRadioGroup from "./DynamicRadioGroup";
import CheckboxGroup from "./CheckboxGroup";
import DynamicCheckboxGroup from "./DynamicCheckboxGroup";
import DynamicViewer from "./DynamicViewer";
import Container from "./Container";
import WorkflowRerunRecreate from "./WorkflowRerunRecreate";
import ButtonLabels from "./ButtonLabels";
import lazyChunk from "../../utils/lazyChunk";

// Recharts is large and only some workflows draw charts, so it loads on first use.
const LazyChart = lazyChunk(() => import(/* webpackChunkName: "chart" */ "./Chart"), "chart");
const Chart = (props) => (
	<Suspense fallback={<div className="text-muted">Loading chart…</div>}>
		<LazyChart {...props} />
	</Suspense>
);

export {
	Text,
	Select,
	Number,
	Checkbox,
	RowContainer,
	RadioGroup,
	Picker,
	Uploader,
	Time,
	Module,
	Unit,
	UnknownElement,
	DynamicSelect,
	DynamicTable,
	TextArea,
	CodeEditor,
	StaticText,
	Hidden,
	AutocompleteSelect,
	CollapsibleRowContainer,
	CollapsibleColContainer,
	DragDropContainer,
	JobNameLocation,
	DynamicRadioGroup,
	CheckboxGroup,
	DynamicCheckboxGroup,
	Container,
	DynamicViewer,
	WorkflowRerunRecreate,
	Chart,
	ButtonLabels
}

export const componentsMap = {
	text: Text,
	select: Select,
	number: Number,
	checkbox: Checkbox,
	rowContainer: RowContainer,
	radioGroup: RadioGroup,
	picker: Picker,
	uploader: Uploader,
	time: Time,
	module: Module,
	unit: Unit,
	dynamicSelect: DynamicSelect,
	dynamicTable: DynamicTable,
	textarea: TextArea,
	codeEditor: CodeEditor,
	staticText: StaticText,
	autocompleteSelect: AutocompleteSelect,
	collapsibleRowContainer: CollapsibleRowContainer,
	collapsibleColContainer: CollapsibleColContainer,
	dragDropContainer: DragDropContainer,
	jobNameLocation: JobNameLocation,
	dynamicRadioGroup: DynamicRadioGroup,
	checkboxGroup: CheckboxGroup,
	dynamicCheckboxGroup: DynamicCheckboxGroup,
	dynamicViewer: DynamicViewer,
	container: Container,
	workflowRerunRecreate: WorkflowRerunRecreate,
	hidden: Hidden,
	chart: Chart,
	buttonLabels: ButtonLabels

};

export const Containers = ["rowContainer", "container", "collapsibleRowContainer", "collapsibleColContainer", "dragDropContainer", "jobNameLocation"];

