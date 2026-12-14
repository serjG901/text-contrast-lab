import type { SceneEditorLabels } from "../../components/scene-editor/scene-editor";

import type { GeometryEditorLabels } from "../../components/geometry-editor/geometry-editor";

import type { TextEditorLabels } from "../../components/text-editor/text-editor";

import type { ModelEditorLabels } from "../../components/model-editor/model-editor";

export interface EditorLabels {
  readonly scene: SceneEditorLabels;
  readonly geometry: GeometryEditorLabels;
  readonly text: TextEditorLabels;
  readonly model: ModelEditorLabels;
}

export interface DefaultSampleContent {
  readonly label: string;
  readonly text: string;
}
