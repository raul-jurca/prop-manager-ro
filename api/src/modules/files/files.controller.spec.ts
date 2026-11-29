import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { ROLES_KEY } from "../../common/decorators/roles.decorator";
import { AUDIT_KEY, AuditMeta } from "../../common/interceptors/audit.interceptor";
import { FilesController } from "./files.controller";

const reflector = new Reflector();
const handler = (name: keyof FilesController) => FilesController.prototype[name];

describe("FilesController metadata", () => {
  it("allows every org role except DEVELOPER on all routes", () => {
    const roles = reflector.get<Role[]>(ROLES_KEY, FilesController);
    expect([...roles].sort()).toEqual(
      [
        Role.SYSTEM_ADMINISTRATOR,
        Role.ORG_ADMIN,
        Role.PUBLISHING_MANAGER,
        Role.AGENT,
        Role.OWNER,
      ].sort(),
    );
    expect(roles).not.toContain(Role.DEVELOPER);
  });

  it("audits commit and download, not presign-upload", () => {
    expect(reflector.get<AuditMeta>(AUDIT_KEY, handler("commit"))).toEqual({
      action: "file.commit",
      entity: "File",
    });
    expect(reflector.get<AuditMeta>(AUDIT_KEY, handler("presignDownload"))).toEqual({
      action: "file.download",
      entity: "ListingDocument",
    });
    expect(reflector.get<AuditMeta>(AUDIT_KEY, handler("presignUpload"))).toBeUndefined();
  });
});
