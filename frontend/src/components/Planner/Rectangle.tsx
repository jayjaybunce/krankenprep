import { useEffect, useRef, type FC } from "react";
import { Rect, Text as KonvaText } from "react-konva";
import type { Shape } from "./planTypes";
import { bakeScale } from "./shapeUtils";
import { ShapeTransformer } from "./ShapeTransformer";
import { Transformer as TransformerType } from "konva/lib/shapes/Transformer";
import Konva from "konva";

type RectangleProps = {
  onChange: (changes: Shape) => void;
  isSelected: boolean;
  shapeProps: Shape;
  onSelect: () => void;
};

export const Reactangle: FC<RectangleProps> = ({
  isSelected,
  shapeProps,
  onSelect,
  onChange,
}) => {
  const trRef = useRef<TransformerType>(null);
  const shapeRef = useRef<Konva.Rect>(null);
  const textRef = useRef<Konva.Text>(null);
  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current]);
    }
  }, [isSelected]);

  const { text: _t, labelFontSize: _lf, ...rectProps } = shapeProps;

  return (
    <>
      <Rect
        draggable={isSelected && !shapeProps.locked}
        onClick={onSelect}
        onTap={onSelect}
        ref={shapeRef}
        {...rectProps}
        id={shapeProps.id}
        name="shape"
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
        onDragMove={(e) => {
          if (textRef.current) {
            textRef.current.x(e.target.x());
            textRef.current.y(e.target.y());
          }
        }}
        onDragEnd={(e) => {
          onChange({
            ...shapeProps,
            x: e.target.x(),
            y: e.target.y(),
          });
        }}
      />
      <KonvaText
        ref={textRef}
        x={shapeProps.x}
        y={shapeProps.y}
        offsetX={250 - (shapeProps.width || 80) / 2}
        offsetY={(shapeProps.labelFontSize || 14) + 4}
        width={500}
        wrap="none"
        rotation={shapeProps.rotation}
        text={shapeProps.text || ""}
        fontSize={shapeProps.labelFontSize || 14}
        fill="white"
        align="center"
        fontStyle="bold"
        name="shape-label"
        visible={!!shapeProps.text}
        onClick={(e) => { e.cancelBubble = true; }}
        onTap={(e) => { e.cancelBubble = true; }}
      />
      {isSelected && !shapeProps.locked && (
        <ShapeTransformer ref={trRef} minDim={Math.min(shapeProps.width || 40, shapeProps.height || 40)} />
      )}
    </>
  );
};
