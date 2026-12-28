import { forwardRef, useContext } from "react";
import { Transformer } from "react-konva";
import { Portal } from "react-konva-utils";
import type Konva from "konva";
import { CanvasZoomContext, TRANSFORMER_LAYER } from "./shapeUtils";

const ANCHOR_SCREEN_PX = 10;
const PADDING_SCREEN_PX = 4;
/** Below this on-screen size, only corner anchors are shown so they don't overlap. */
const SMALL_SHAPE_SCREEN_PX = 36;

const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];
const ALL_ANCHORS = [...CORNERS, "top-center", "middle-right", "middle-left", "bottom-center"];

type ShapeTransformerProps = {
  /** Smallest dimension of the shape, in canvas units. */
  minDim?: number;
  flipEnabled?: boolean;
  keepRatio?: boolean;
  cornersOnly?: boolean;
  onTransformEnd?: () => void;
};

/**
 * Shared Transformer for every shape:
 *  - constant on-screen anchor size, regardless of shape size or canvas zoom
 *  - a little padding so anchors on tiny shapes don't sit on top of each other
 *  - only corner anchors on small shapes
 *  - portaled into the top layer so shapes in front of the selected one never
 *    cover its handles (selection keeps the shape at its real z-order)
 */
export const ShapeTransformer = forwardRef<Konva.Transformer, ShapeTransformerProps>(
  ({ minDim, flipEnabled = false, keepRatio, cornersOnly, onTransformEnd }, ref) => {
    const zoom = useContext(CanvasZoomContext) || 1;
    const small = minDim !== undefined && minDim * zoom < SMALL_SHAPE_SCREEN_PX;
    return (
      <Portal selector={`.${TRANSFORMER_LAYER}`} enabled>
        <Transformer
          ref={ref}
          flipEnabled={flipEnabled}
          keepRatio={keepRatio}
          anchorSize={ANCHOR_SCREEN_PX / zoom}
          anchorCornerRadius={2 / zoom}
          borderStrokeWidth={1 / zoom}
          padding={PADDING_SCREEN_PX / zoom}
          rotateAnchorOffset={24 / zoom}
          enabledAnchors={cornersOnly || small ? CORNERS : ALL_ANCHORS}
          onTransformEnd={onTransformEnd}
        />
      </Portal>
    );
  },
);
ShapeTransformer.displayName = "ShapeTransformer";
