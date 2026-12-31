import { useEffect } from "react";
import { toast } from "sonner";

/** The one Undo on screen, and the text it belongs to. */
let offered: { text: string; toast: string | number } | null = null;

const withdraw = () => {
  if (!offered) return;
  const { toast: id } = offered;
  offered = null;
  toast.dismiss(id);
  // A message that hasn't been drawn yet misses the first call.
  setTimeout(() => toast.dismiss(id), 300);
};

/** Offers to undo a change to the ad's text. The offer ends once the text changes again, so it can't take anyone's words with it. */
export function useUndo(text: string) {
  useEffect(() => {
    if (offered && offered.text !== text) withdraw();
  }, [text]);
  return (message: string, newText: string, undo: () => void) => {
    withdraw();
    const offer = {
      text: newText,
      toast: toast.success(message, {
        duration: 12_000,
        action: {
          label: "Undo",
          onClick: () => {
            if (offered === offer) undo();
          },
        },
      }),
    };
    offered = offer;
  };
}
