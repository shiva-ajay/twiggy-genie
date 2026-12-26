// The pink genie in a cooking pot. The movement is in styles.css.
export function Genie({ happy = false }: { happy?: boolean }) {
  return <div className={happy ? "genie happy" : "genie"} role="img" aria-label="Genie" />;
}
