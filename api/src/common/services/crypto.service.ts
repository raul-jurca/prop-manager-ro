import { Injectable } from "@nestjs/common";
import * as bcrypt from "bcrypt";

const PASSWORD_ROUNDS = 12;
const TOKEN_ROUNDS = 10;

@Injectable()
export class CryptoService {
  hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, PASSWORD_ROUNDS);
  }

  comparePassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  hashToken(raw: string): Promise<string> {
    return bcrypt.hash(raw, TOKEN_ROUNDS);
  }

  compareToken(raw: string, hash: string): Promise<boolean> {
    return bcrypt.compare(raw, hash);
  }
}
