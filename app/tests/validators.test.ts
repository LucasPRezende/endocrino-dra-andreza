import { describe, expect, it } from "vitest";
import { loginSchema } from "@/lib/validators/auth";
import {
  createClinicSchema,
  updateClinicSchema,
} from "@/lib/validators/clinics";
import { createPetSchema, updatePetSchema } from "@/lib/validators/pets";
import { createTutorSchema, updateTutorSchema } from "@/lib/validators/tutors";

const SAMPLE_UUID = "11111111-1111-4111-8111-111111111111";

describe("Zod validators", () => {
  describe("createClinicSchema / updateClinicSchema", () => {
    it("aceita payload válido e converte strings vazias opcionais para null", () => {
      const parsed = createClinicSchema.parse({
        name: "  Clínica Vet Sul  ",
        city: "  Volta Redonda ",
        address: "",
        whatsapp: "   ",
        financeContact: "",
        defaultRoomFeeCents: 6000,
        notes: "",
      });

      expect(parsed).toEqual({
        name: "Clínica Vet Sul",
        city: "Volta Redonda",
        address: null,
        whatsapp: null,
        financeContact: null,
        defaultRoomFeeCents: 6000,
        notes: null,
      });
    });

    it("rejeita float ou valor negativo em defaultRoomFeeCents", () => {
      const floatResult = createClinicSchema.safeParse({
        name: "Clínica Teste",
        city: "Resende",
        defaultRoomFeeCents: 60.5,
      });
      expect(floatResult.success).toBe(false);

      const negativeResult = createClinicSchema.safeParse({
        name: "Clínica Teste",
        city: "Resende",
        defaultRoomFeeCents: -100,
      });
      expect(negativeResult.success).toBe(false);
    });

    it("rejeita strings curtas e update vazio", () => {
      expect(
        createClinicSchema.safeParse({
          name: "A",
          city: "V",
          defaultRoomFeeCents: 0,
        }).success,
      ).toBe(false);

      expect(updateClinicSchema.safeParse({}).success).toBe(false);
    });
  });

  describe("createTutorSchema / updateTutorSchema", () => {
    it("aceita payload válido, normaliza e-mail e converte opcionais vazios para null", () => {
      const parsed = createTutorSchema.parse({
        name: "Maria Clara",
        phone: "(24) 99999-1234",
        cpf: "",
        email: "",
        city: "   ",
        address: "",
        notes: "",
      });

      expect(parsed).toEqual({
        name: "Maria Clara",
        phone: "(24) 99999-1234",
        cpf: null,
        email: null,
        city: null,
        address: null,
        notes: null,
      });
    });

    it("rejeita strings curtas, e-mail inválido e update vazio", () => {
      expect(
        createTutorSchema.safeParse({
          name: "A",
          phone: "1234567",
        }).success,
      ).toBe(false);

      expect(
        createTutorSchema.safeParse({
          name: "Maria",
          phone: "24999991234",
          email: "email-invalido",
        }).success,
      ).toBe(false);

      expect(updateTutorSchema.safeParse({}).success).toBe(false);
    });
  });

  describe("createPetSchema / updatePetSchema", () => {
    it("aceita payload válido com defaults e converte '' para null nos opcionais", () => {
      const parsed = createPetSchema.parse({
        tutorId: SAMPLE_UUID,
        name: "Thor",
        species: "dog",
        birthDate: "",
        referringClinicId: "",
        referringVetName: "",
        referringVetPhone: "   ",
        breed: "",
        microchip: "",
        coatColor: "",
        dietNotes: "",
        allergies: "",
      });

      expect(parsed).toEqual({
        tutorId: SAMPLE_UUID,
        name: "Thor",
        species: "dog",
        sex: "unknown",
        neutered: false,
        birthDate: null,
        referringClinicId: null,
        referringVetName: null,
        referringVetPhone: null,
        breed: null,
        microchip: null,
        coatColor: null,
        dietNotes: null,
        allergies: null,
      });
    });

    it("rejeita UUID inválido, espécie inválida, data impossível e update vazio", () => {
      expect(
        createPetSchema.safeParse({
          tutorId: "nao-e-uuid",
          name: "Thor",
          species: "dog",
        }).success,
      ).toBe(false);

      expect(
        createPetSchema.safeParse({
          tutorId: SAMPLE_UUID,
          name: "Piu",
          species: "bird",
        }).success,
      ).toBe(false);

      expect(
        createPetSchema.safeParse({
          tutorId: SAMPLE_UUID,
          name: "Mel",
          species: "cat",
          birthDate: "2024-02-30",
        }).success,
      ).toBe(false);

      expect(updatePetSchema.safeParse({}).success).toBe(false);
    });
  });

  describe("loginSchema", () => {
    it("normaliza e-mail e limpa espaços do totpCode", () => {
      const parsed = loginSchema.parse({
        email: "  Andreza@EndocrinoVet.COM.BR ",
        password: "secret",
        totpCode: " 123 456 ",
      });

      expect(parsed).toEqual({
        email: "andreza@endocrinovet.com.br",
        password: "secret",
        totpCode: "123456",
      });

      expect(
        loginSchema.parse({
          email: "andreza@endocrinovet.com.br",
          password: "secret",
          totpCode: "",
        }).totpCode,
      ).toBeUndefined();
    });

    it("rejeita e-mail inválido, senha vazia e totpCode fora de 6 dígitos", () => {
      expect(
        loginSchema.safeParse({ email: "invalido", password: "123" }).success,
      ).toBe(false);
      expect(
        loginSchema.safeParse({
          email: "a@b.com",
          password: "",
        }).success,
      ).toBe(false);
      expect(
        loginSchema.safeParse({
          email: "a@b.com",
          password: "123",
          totpCode: "12345",
        }).success,
      ).toBe(false);
      expect(
        loginSchema.safeParse({
          email: "a@b.com",
          password: "123",
          totpCode: "12ab56",
        }).success,
      ).toBe(false);
    });
  });
});
