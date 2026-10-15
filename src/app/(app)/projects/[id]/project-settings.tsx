"use client";

import { useState, useTransition } from "react";
import { deleteProject } from "@/app/actions/projects";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui";
import type { Project } from "@/lib/types";
import { ProjectForm } from "../project-form";

export function ProjectSettings({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const [deleting, startDelete] = useTransition();

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Project settings
      </Button>
      {open && (
        <Modal title="Project settings" onClose={() => setOpen(false)}>
          <ProjectForm project={project} />
          <div className="mt-6 border-t border-border pt-4">
            <Button
              variant="danger"
              disabled={deleting}
              onClick={() => {
                if (confirm(`Delete "${project.name}" and all its tasks? This can't be undone.`)) {
                  startDelete(() => deleteProject(project.id));
                }
              }}
            >
              {deleting ? "Deleting…" : "Delete project"}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
