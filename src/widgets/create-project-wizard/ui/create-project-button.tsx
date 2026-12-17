import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { CreateProjectWizard } from "./create-project-wizard";

/** Tombol "Create Project Template" beserta wizard-nya. Pemanggil yang mengecek hak `projects` create. */
export function CreateProjectButton({ startOpen = false, onClose }: {
  /** Langsung terbuka (alamat /projects/new). */
  startOpen?: boolean;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <Button type="button" variant="solid" leadingIcon={<Plus />} onClick={() => setOpen(true)}>
        Create Project Template
      </Button>
      {open ? (
        <CreateProjectWizard
          onClose={() => {
            setOpen(false);
            onClose?.();
          }}
        />
      ) : null}
    </>
  );
}
