import Svg, { Circle, Path } from "react-native-svg";
import type { ReactNode } from "react";
import { decorativeSvg } from "../art/hidden";

export type IconProps = { size?: number; colour: string };

function Icon({
  name,
  size = 24,
  colour,
  children,
}: IconProps & { name: string; children: ReactNode }) {
  return (
    <Svg
      testID={`icon-${name}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={colour}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...decorativeSvg()}
    >
      {children}
    </Svg>
  );
}

export function House(p: IconProps) {
  return (
    <Icon name="house" {...p}>
      <Path d="M3 11.5 12 4l9 7.5" />
      <Path d="M5.5 10v10h13V10" />
      <Path d="M10 20v-5.5h4V20" />
    </Icon>
  );
}

export function Flag(p: IconProps) {
  return (
    <Icon name="flag" {...p}>
      <Path d="M5 21V4" />
      <Path d="M5 4h13l-2.5 4 2.5 4H5" />
    </Icon>
  );
}

export function Paw(p: IconProps) {
  return (
    <Icon name="paw" {...p}>
      <Circle cx={5.5} cy={11} r={1.8} />
      <Circle cx={9.5} cy={6.5} r={1.8} />
      <Circle cx={14.5} cy={6.5} r={1.8} />
      <Circle cx={18.5} cy={11} r={1.8} />
      <Path d="M12 12c-3 0-5.5 3-5.5 5.5 0 1.8 1.5 2.5 3 2.5 1 0 1.6-.4 2.5-.4s1.5.4 2.5.4c1.5 0 3-.7 3-2.5C17.5 15 15 12 12 12Z" />
    </Icon>
  );
}

export function Check(p: IconProps) {
  return (
    <Icon name="check" {...p}>
      <Path d="m5 12.5 4.5 4.5L19 7.5" />
    </Icon>
  );
}

export function Pause(p: IconProps) {
  return (
    <Icon name="pause" {...p}>
      <Path d="M9 5v14" />
      <Path d="M15 5v14" />
    </Icon>
  );
}

export function Cross(p: IconProps) {
  return (
    <Icon name="cross" {...p}>
      <Path d="m6 6 12 12" />
      <Path d="M18 6 6 18" />
    </Icon>
  );
}

export function Dot(p: IconProps) {
  return (
    <Icon name="dot" {...p}>
      <Circle cx={12} cy={12} r={5} />
    </Icon>
  );
}

export function Medal(p: IconProps) {
  return (
    <Icon name="medal" {...p}>
      <Circle cx={12} cy={15} r={5} />
      <Path d="m8.5 11.5-2.5-8.5h5l1 4 1-4h5l-2.5 8.5" />
    </Icon>
  );
}

export function Rosette(p: IconProps) {
  return (
    <Icon name="rosette" {...p}>
      <Circle cx={12} cy={9.5} r={5.5} />
      <Path d="m9 14.5-1.5 6.5 4.5-2 4.5 2-1.5-6.5" />
    </Icon>
  );
}

export function Alert(p: IconProps) {
  return (
    <Icon name="alert" {...p}>
      <Path d="M12 3.5 21.5 20h-19Z" />
      <Path d="M12 10v4.5" />
      <Path d="M12 17.2v.1" />
    </Icon>
  );
}

export function Camera(p: IconProps) {
  return (
    <Icon name="camera" {...p}>
      <Path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
      <Circle cx={12} cy={13} r={3.5} />
    </Icon>
  );
}

export function Info(p: IconProps) {
  return (
    <Icon name="info" {...p}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 11v6" />
      <Path d="M12 7.6v.1" />
    </Icon>
  );
}
