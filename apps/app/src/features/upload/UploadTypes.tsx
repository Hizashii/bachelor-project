import type { Copy } from "../../i18n";

export type UploadType = "shipments" | "express" | "economy" | "sea" | "prices";

const TYPES: { id: UploadType; title: keyof Copy; text: keyof Copy }[] = [
  {
    id: "shipments",
    title: "uploadTypeShipments",
    text: "uploadTypeShipmentsText",
  },
  { id: "express", title: "uploadTypeExpress", text: "uploadTypeExpressText" },
  { id: "economy", title: "uploadTypeEconomy", text: "uploadTypeEconomyText" },
  { id: "sea", title: "uploadTypeSea", text: "uploadTypeSeaText" },
  { id: "prices", title: "uploadTypePrices", text: "uploadTypePricesText" },
];

type Props = {
  copy: Copy;
  selected: UploadType;
  onSelect: (type: UploadType) => void;
};

// Lets the user say what the file is, so nothing has to be guessed from its contents.
export function UploadTypePicker({ copy, selected, onSelect }: Props) {
  return (
    <fieldset className="upload-types">
      <legend>{copy.uploadTypeHeading}</legend>
      {TYPES.map((type) => (
        <label
          className={`white-card upload-type${selected === type.id ? " selected" : ""}`}
          key={type.id}
        >
          <input
            type="radio"
            name="upload-type"
            checked={selected === type.id}
            onChange={() => onSelect(type.id)}
          />
          <strong>{copy[type.title] as string}</strong>
          <span className="upload-type-text">{copy[type.text] as string}</span>
        </label>
      ))}
    </fieldset>
  );
}
