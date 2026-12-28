import { useRef, type FC, type RefObject, useState, useEffect, useMemo } from "react";
import { Stage as StageType } from "konva/lib/Stage";
import { Layer, Stage, Rect, Group } from "react-konva";
import type { KonvaEventObject, NodeConfig, Node } from "konva/lib/Node";
import { Reactangle } from "./Rectangle";
import { Circle } from "./Circle";
import { Triangle } from "./Triangle";
import { RightTriangle } from "./RightTriangle";
import { Ring } from "./Ring";
import { Image } from "./Image";
import { Line } from "./Line";
import { Text } from "./Text";
import Konva from "konva";
import type { Shape } from "./planTypes";
import { normalizeShapes, TRANSFORMER_LAYER } from "./shapeUtils";
import { ShapeTransformer } from "./ShapeTransformer";

type PlanTabProps = {
  setSelectedId: (id: string | null) => void;
  setSelectedIds: (ids: string[]) => void;
  selectedIds: string[];
  selectedId: string | null;
  shapes: Shape[];
  handleContextMenu: (
    e: KonvaEventObject<PointerEvent, Node<NodeConfig>>,
  ) => void;
  handleChange: (changes: Shape) => void;
  onGroupTransform: (selectedIds: string[], groupNode: Konva.Group) => void;
  backgroundSrc: string;
  isActive: boolean;
  ref?: RefObject<StageType | null>;
  groupKey: number;
  drawingMode: boolean;
  onAddLine: (line: Shape) => void;
  drawingColor: string;
  drawingThickness: number;
  height?: number;
  width?: number;
};

export const PlanTab: FC<PlanTabProps> = ({
  setSelectedId,
  setSelectedIds,
  shapes: rawShapes,
  handleContextMenu,
  handleChange,
  onGroupTransform,
  selectedId,
  selectedIds,
  isActive,
  backgroundSrc,
  ref,
  drawingMode,
  onAddLine,
  drawingColor,
  drawingThickness,
  height,
  width,
}) => {
  const [selectionRect, setSelectionRect] = useState({
    visible: false,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
  });
  const justCompletedDragSelection = useRef(false);
  const isDrawing = useRef(false);
  const [currentLine, setCurrentLine] = useState<Shape | null>(null);

  const groupRef = useRef<Konva.Group>(null);
  const trRef = useRef<Konva.Transformer>(null);

  // Repairs plans saved with a leftover scaleX/scaleY (see bakeScale) so they
  // render, and are edited, at a stable size.
  const shapes = useMemo(() => normalizeShapes(rawShapes), [rawShapes]);

  // Attach transformer to group when selection changes
  useEffect(() => {
    if (selectedIds.length && groupRef.current && trRef.current) {
      trRef.current.nodes([groupRef.current]);
      trRef.current.getLayer()?.batchDraw();
    } else if (trRef.current) {
      trRef.current.nodes([]);
      trRef.current?.getLayer()?.batchDraw();
    }
  }, [selectedIds, shapes]);

  const isShapeLocked = (id: string) => {
    const shape = shapes.find((s) => s.id === id);
    return shape?.locked || false;
  };

  const renderShape = (
    shape: Shape,
    isSelected: boolean,
    inGroup: boolean = false,
  ) => {
    // Add stroke to selected shapes in group, preserving all original properties
    let modifiedShapeProps = shape;

    if (inGroup) {
      if (shape.type === "img") {
        // For images, only add stroke - don't modify fill
        modifiedShapeProps = {
          ...shape,
        };
      } else {
        // For other shapes, add stroke and ensure fill is preserved
        modifiedShapeProps = {
          ...shape,
        };
      }
    }

    const commonProps = {
      // No individual selection while a shape is part of a multi-select group
      // Locked shapes can still be selected (so they can be unlocked); they
      // just can't be moved or resized.
      onSelect: inGroup ? () => {} : () => setSelectedId(shape.id),
      onChange: handleChange,
      isSelected,
      shapeProps: modifiedShapeProps,
    };

    switch (shape.type) {
      case "rect":
        return <Reactangle key={shape.id} {...commonProps} />;
      case "circle":
        return <Circle key={shape.id} {...commonProps} />;
      case "triangle":
        return <Triangle key={shape.id} {...commonProps} />;
      case "right triangle":
        return <RightTriangle key={shape.id} {...commonProps} />;
      case "ring":
        return <Ring key={shape.id} {...commonProps} />;
      case "img":
        return shape.src ? (
          <Image key={shape.id} {...commonProps} src={shape.src} />
        ) : null;
      case "line":
        return <Line key={shape.id} {...commonProps} />;
      case "text":
        return <Text key={shape.id} {...commonProps} />;
      default:
        return null;
    }
  };

  const pointerPos = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
    const stage = e.target.getStage();
    return stage?.getPointerPosition();
  };

  const handleMouseDown = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
    justCompletedDragSelection.current = false;
    // Drawing mode
    if (drawingMode) {
      isDrawing.current = true;
      const pos = pointerPos(e);
      if (!pos) return;

      const newLine: Shape = {
        type: "line",
        points: [0, 0],
        x: pos.x,
        y: pos.y,
        stroke: drawingColor,
        strokeWidth: drawingThickness,
        id: Date.now().toString(),
        scaleX: 1,
        scaleY: 1,
        height: 0,
        width: 0,
        rotation: 0,
        fill: "",
        opacity: 1,
      };
      setCurrentLine(newLine);
      return;
    }

    // Ignore clicks on transformer, group, or shape labels
    if (
      e.target.getParent() === trRef.current ||
      e.target.parent === groupRef.current ||
      e.target.attrs.name === "shape-label"
    ) {
      return;
    }

    const clickedOnEmpty =
      e.target === e.target.getStage() || e.target.attrs.id === "background";

    if (clickedOnEmpty) {
      // Don't   selection yet - just start the selection rectangle
      // Selection will be cleared in onClick if it was a click (not a drag)
      const pos = pointerPos(e);
      if (!pos) return;

      setSelectionRect({
        visible: true,
        x1: pos.x,
        y1: pos.y,
        x2: pos.x,
        y2: pos.y,
      });
    }
  };

  const handleMouseMove = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
    // Drawing mode
    if (drawingMode && isDrawing.current && currentLine) {
      const pos = pointerPos(e);
      if (!pos) return;

      const newPoints = [
        ...(currentLine.points || []),
        pos.x - currentLine.x,
        pos.y - currentLine.y,
      ];

      setCurrentLine({
        ...currentLine,
        points: newPoints,
      });
      return;
    }

    if (!selectionRect.visible) return;

    const pos = pointerPos(e);
    if (!pos) return;

    setSelectionRect((prev) => ({
      ...prev,
      x2: pos.x,
      y2: pos.y,
    }));
  };

  const handleMouseUp = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
    // Drawing mode
    if (drawingMode && isDrawing.current && currentLine) {
      isDrawing.current = false;
      onAddLine(currentLine);
      setCurrentLine(null);
      return;
    }

    if (!selectionRect.visible) return;

    const stage = e.target.getStage();
    if (!stage) return;

    const shapeNodes = stage.find(".shape");

    const box = {
      x: Math.min(selectionRect.x1, selectionRect.x2),
      y: Math.min(selectionRect.y1, selectionRect.y2),
      width: Math.abs(selectionRect.x2 - selectionRect.x1),
      height: Math.abs(selectionRect.y2 - selectionRect.y1),
    };

    // Hide selection rectangle BEFORE updating state
    setSelectionRect({
      visible: false,
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
    });
    // Either way the selection is decided here, so the click that follows
    // this mouseup must not change it again.
    justCompletedDragSelection.current = true;

    // A click (or a tiny accidental drag) on empty space: clear everything,
    // whether one item or many were selected.
    if (box.width < 4 && box.height < 4) {
      setSelectedId(null);
      setSelectedIds([]);
      return;
    }

    const selected: string[] = [];
    shapeNodes.forEach((shapeNode) => {
      const shapeBox = shapeNode.getClientRect();
      if (!Konva.Util.haveIntersection(box, shapeBox)) return;
      const shapeId = shapeNode.id();
      if (shapeId && shapeId !== "background" && !isShapeLocked(shapeId)) {
        selected.push(shapeId);
      }
    });

    // Dragging a box over nothing also clears the selection.
    setSelectedId(null);
    setSelectedIds(selected);
  };

  return (
    <Stage
      ref={ref}
      width={width}
      height={height}
      className={`${isActive ? "block" : "hidden"}`}
      onClick={(e) => {
        // Don't process click if we just completed a drag selection
        if (justCompletedDragSelection.current) {
          justCompletedDragSelection.current = false;
          return;
        }

        // Only clear selection on click if we're not dragging
        if (!selectionRect.visible) {
          const clickedOnEmpty =
            e.target === e.target.getStage() || e.target.attrs.id === "background";
          if (clickedOnEmpty) {
            setSelectedId(null);
            setSelectedIds([]);
          }
        }
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onTouchStart={handleMouseDown}
      onTouchMove={handleMouseMove}
      onTouchEnd={handleMouseUp}
      onContextMenu={handleContextMenu}
    >
      <Layer>
        {backgroundSrc && (
          <Image
            src={backgroundSrc}
            shapeProps={{
              id: "background",
              x: 0,
              y: 0,
              width: width,
              height: height,
              type: "img",
              src: backgroundSrc,
              scaleX: 1,
              scaleY: 1,
              stroke: "",
              strokeWidth: 0,
              rotation: 0,
              fill: "",
              opacity: 1,
            }}
            onSelect={() => {}}
            onChange={() => {}}
            isSelected={false}
          />
        )}
        {/* Shapes paint in array order (last = front). A single-selected shape
            stays at its real z-order — its transformer is portaled to the top
            layer instead — so selecting never reorders or remounts it.
            Multi-selected shapes live in the draggable group below. */}
        {shapes
          .filter((shape) => !selectedIds.includes(shape.id))
          .map((shape) => renderShape(shape, shape.id === selectedId))}
        {/* Render current line being drawn */}
        {currentLine && (
          <Line
            shapeProps={currentLine}
            isSelected={false}
            onSelect={() => {}}
            onChange={() => {}}
          />
        )}
      </Layer>
      <Layer>
        {/* Group for multi-selected shapes only */}
        {selectedIds.length > 0 && (
          <>
            <Group
              ref={groupRef}
              // groupKey={groupKey}
              draggable
              onDragEnd={() => {
                if (groupRef.current) {
                  onGroupTransform(selectedIds, groupRef.current);
                  if (trRef.current) {
                    trRef.current.clearCache();
                  }
                }
              }}
              onTransformEnd={() => {
                if (groupRef.current) {
                  onGroupTransform(selectedIds, groupRef.current);
                  trRef.current?.forceUpdate();
                  trRef.current?.getLayer()?.batchDraw();
                }
              }}
            >
              {shapes
                .filter((shape) => selectedIds.includes(shape.id))
                .map((shape) => renderShape(shape, false, true))}
            </Group>
            {/* Corner-only + keepRatio: group scaling is uniform, which is
                what lets handleGroupTransform bake it into each shape exactly
                (non-uniform scale of a rotated shape would need a skew). */}
            <ShapeTransformer ref={trRef} cornersOnly keepRatio />
          </>
        )}
        {/* Single-shape transformers are portaled in here (ShapeTransformer). */}
        <Group name={TRANSFORMER_LAYER} />
        <Rect
          x={Math.min(selectionRect.x1, selectionRect.x2)}
          y={Math.min(selectionRect.y1, selectionRect.y2)}
          width={Math.abs(selectionRect.x2 - selectionRect.x1)}
          height={Math.abs(selectionRect.y2 - selectionRect.y1)}
          fill="rgba(0, 123, 255, 0.3)"
          stroke="rgba(0, 123, 255, 0.8)"
          strokeWidth={2}
          visible={selectionRect.visible}
        />
      </Layer>
    </Stage>
  );
};
