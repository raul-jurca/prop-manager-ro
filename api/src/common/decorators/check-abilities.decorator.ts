import { SetMetadata } from "@nestjs/common";
import { RequiredRule } from "../casl/ability.types";

export const CHECK_ABILITIES_KEY = "check_abilities";
export const CheckAbilities = (...rules: RequiredRule[]): MethodDecorator & ClassDecorator =>
  SetMetadata(CHECK_ABILITIES_KEY, rules);
