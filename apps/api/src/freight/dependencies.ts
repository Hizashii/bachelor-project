// Dependencies shared by the freight route and service composition.
// It contains types only, not service creation or HTTP behavior.

import type { ImportService } from "../imports/importService.ts";
import type { ImportLibrary } from "../imports/library.ts";
import type { LibraryService } from "../library/service.ts";
import type { PricingService } from "../tariffs/pricing.ts";
import type { TariffService } from "../tariffs/service.ts";
import type { ShipmentBasisService } from "../tenders/basis.ts";
import type { BidService } from "../tenders/bidService.ts";
import type { ExchangeRateService } from "../tenders/exchangeRate.ts";
import type { SeaBidService } from "../tenders/seaBids.ts";
import type { SeaLanesService } from "../tenders/seaLanes.ts";
import type { TenderService } from "../tenders/service.ts";

export type FreightDependencies = {
  // Carrier directory used by tender and pricing screens.
  listCarriers: () => Promise<{ organisationId: string; name: string }[]>;
  listCarrierContacts: () => Promise<
    { organisationId: string; name: string; email: string }[]
  >;
  imports: ImportService;
  library: ImportLibrary;
  tariffs: TariffService;
  pricing: PricingService;
  tenders: TenderService;
  bids: BidService;
  basis: ShipmentBasisService;
  exchangeRates: ExchangeRateService;
  seaLanes: SeaLanesService;
  seaBids: SeaBidService;
  documentLibrary: LibraryService;
};

export type ImportRouteDependencies = Pick<
  FreightDependencies,
  "imports" | "library"
>;

export type TariffRouteDependencies = Pick<
  FreightDependencies,
  "listCarriers" | "tariffs" | "pricing"
>;

export type SeaRouteDependencies = Pick<
  FreightDependencies,
  "tenders" | "exchangeRates" | "seaLanes" | "seaBids"
>;

export type TenderRouteDependencies = Pick<
  FreightDependencies,
  | "listCarriers"
  | "listCarrierContacts"
  | "tenders"
  | "seaBids"
  | "bids"
  | "basis"
  | "exchangeRates"
  | "seaLanes"
  | "documentLibrary"
>;

export type AwardRouteDependencies = Pick<
  FreightDependencies,
  "listCarrierContacts" | "tenders" | "seaBids" | "bids"
>;
