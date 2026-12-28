import { useEffect, useRef, type FC } from "react";
import { Line as KonvaLine } from "react-konva";
import type { Shape } from "./planTypes";
import { bakeScale } from "./shapeUtils";
import { ShapeTransformer } from "./ShapeTransformer";
import { Transformer as TransformerType } from "konva/lib/shapes/Transformer";
import Konva from "konva";

type LineProps = {
  onChange: (changes: Shape) => void;
  isSelected: boolean;
  shapeProps: Shape;
  onSelect: () => void;
};

export const Line: FC<LineProps> = ({
  isSelected,
  shapeProps,
  onSelect,
  onChange,
}) => {
  const trRef = useRef<TransformerType>(null);
  const shapeRef = useRef<Konva.Line>(null);

  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current]);
    }
  }, [isSelected]);

  const pts = shapeProps.points || [];
  const xs = pts.filter((_, i) => i % 2 === 0);
  const ys = pts.filter((_, i) => i % 2 === 1);
  // Lines are thin, so the longer side is the meaningful "size" here.
  const lineMaxDim =
    pts.length < 4
      ? 40
      : Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));

  return (
    <>
      <KonvaLine
        draggable={isSelected && !shapeProps.locked}
        onClick={onSelect}
        onTap={onSelect}
        ref={shapeRef}
        points={shapeProps.points || []}
        stroke={shapeProps.stroke}
        strokeWidth={shapeProps.strokeWidth}
        lineCap="round"
        lineJoin="round"
        tension={0.5}
        globalCompositeOperation="source-over"
        id={shapeProps.id}
        name="shape"
        x={shapeProps.x}
        y={shapeProps.y}
        scaleX={shapeProps.scaleX}
        scaleY={shapeProps.scaleY}
        rotation={shapeProps.rotation}
        opacity={shapeProps.opacity}
        onTransformEnd={() => {
          const node = shapeRef.current;
          if (!node) return;
          const sx = node.scaleX();
          const sy = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          onChange(
            bakeScale(
              { ...shapeProps, x: node.x(), y: node.y(), rotation: node.rotation() },
              sx,
              sy,
            ),
          );
        }}
        onDragEnd={(e) => {
          onChange({
            ...shapeProps,
            x: e.target.x(),
            y: e.target.y(),
          });
        }}
      />
      {isSelected && !shapeProps.locked && (
        <ShapeTransformer ref={trRef} minDim={lineMaxDim} />
      )}
    </>
  );
};
