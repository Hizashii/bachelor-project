// Builds the freight services once, all on top of the same SharePoint storage.

import { permissions } from "../auth/permissions.ts";
import { ImportService } from "../imports/importService.ts";
import { ImportLibrary } from "../imports/library.ts";
import { LibraryService } from "../library/service.ts";
import { Documents } from "../storage/documents.ts";
import type { StorageAdapter } from "../storage/types.ts";
import { PricingService } from "../tariffs/pricing.ts";
import { TariffService } from "../tariffs/service.ts";
import { ShipmentBasisService } from "../tenders/basis.ts";
import { BidService } from "../tenders/bidService.ts";
import { ExchangeRateService } from "../tenders/exchangeRate.ts";
import { SeaBidService } from "../tenders/seaBids.ts";
import { SeaLanesService } from "../tenders/seaLanes.ts";
import { TenderService } from "../tenders/service.ts";
import type { FreightDependencies } from "./dependencies.ts";

export function createFreightServices(
  storage: StorageAdapter,
  listCarriers: FreightDependencies["listCarriers"],
  listCarrierContacts: FreightDependencies["listCarrierContacts"],
): FreightDependencies {
  const documents = new Documents(storage);
  const imports = new ImportService({ documents, permissions });
  const tariffs = new TariffService({ documents, permissions });
  const tenders = new TenderService({ documents, permissions });
  const bids = new BidService({ documents, permissions, tenders });
  const exchangeRates = new ExchangeRateService({ documents });
  const seaLanes = new SeaLanesService({ documents, tenders });
  return {
    listCarriers,
    listCarrierContacts,
    imports,
    library: new ImportLibrary(imports, documents),
    tariffs,
    tenders,
    bids,
    basis: new ShipmentBasisService({ documents, tenders }),
    exchangeRates,
    seaLanes,
    documentLibrary: new LibraryService({ documents }),
    seaBids: new SeaBidService({
      documents,
      permissions,
      tenders,
      lanes: seaLanes,
      rates: exchangeRates,
    }),
    pricing: new PricingService({ tariffs, permissions }),
  };
}
