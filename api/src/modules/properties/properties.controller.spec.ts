import { AccessTokenPayload } from "../auth/auth.types";
import { CreatePropertyDto } from "./dto/create-property.dto";
import { UpdatePropertyDto } from "./dto/update-property.dto";
import { PropertiesController } from "./properties.controller";
import { PropertiesService } from "./properties.service";

describe("PropertiesController", () => {
  let service: jest.Mocked<PropertiesService>;
  let controller: PropertiesController;
  const currentUser: AccessTokenPayload = {
    sub: "user-1",
    email: "u@test.ro",
    role: "ORG_ADMIN",
    organization_id: "org-1",
    sid: "sid-1",
    type: "access",
    iat: 0,
    exp: 0,
  };

  beforeEach(() => {
    service = {
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    } as unknown as jest.Mocked<PropertiesService>;
    controller = new PropertiesController(service);
  });

  it("findAll delegates to the service with the resolved user and organizationId", async () => {
    service.findAll.mockResolvedValue([]);
    await controller.findAll(currentUser, "org-1");
    expect(service.findAll).toHaveBeenCalledWith(currentUser, "org-1");
  });

  it("findOne delegates to the service", async () => {
    service.findOne.mockResolvedValue({} as never);
    await controller.findOne("org-1", "prop-1");
    expect(service.findOne).toHaveBeenCalledWith("org-1", "prop-1");
  });

  it("create delegates to the service", async () => {
    const dto = new CreatePropertyDto();
    service.create.mockResolvedValue({} as never);
    await controller.create(currentUser, "org-1", dto);
    expect(service.create).toHaveBeenCalledWith(currentUser, "org-1", dto);
  });

  it("update delegates to the service", async () => {
    const dto = new UpdatePropertyDto();
    service.update.mockResolvedValue({} as never);
    await controller.update(currentUser, "org-1", "prop-1", dto);
    expect(service.update).toHaveBeenCalledWith(currentUser, "org-1", "prop-1", dto);
  });
});
