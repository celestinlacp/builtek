// Module declaration for fabric.js v5 which does not ship TypeScript types.
// Using 'any' is intentional — fabric is imported dynamically inside useEffect
// in PlanAnnotationCanvas.tsx to avoid SSR issues.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare module 'fabric' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fabric: any
  export = fabric
  export const Canvas: any
  export const Rect: any
  export const Circle: any
  export const Line: any
  export const IText: any
  export const Triangle: any
  export const Group: any
}
