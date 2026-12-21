import type { ObjectId } from "bson";
import { startOfDay, endOfDay } from "date-fns";
import { TransmissionStat } from "shared/models";
import { EFFECTIF_HORS_CONSERVATION } from "shared/models/data/effectifs.model";

import { effectifsQueueDb, transmissionDailyReportDb } from "@/common/model/collections";

const estEnAttente = { $eq: [{ $ifNull: ["$processed_at", null] }, null] };

const erreursDeValidation = { $ifNull: ["$validation_errors", []] };
const refuseSeulementHorsConservation = {
  $and: [
    { $gt: [{ $size: erreursDeValidation }, 0] },
    {
      $allElementsTrue: [
        {
          $map: {
            input: erreursDeValidation,
            as: "erreur",
            in: { $eq: ["$$erreur.message", EFFECTIF_HORS_CONSERVATION] },
          },
        },
      ],
    },
  ],
};

const groupPipeline = {
  total: {
    $sum: 1,
  },
  error: {
    $sum: { $cond: [{ $and: [{ $eq: ["$has_error", true] }, { $not: [refuseSeulementHorsConservation] }] }, 1, 0] },
  },
  success: {
    $sum: { $cond: [{ $and: [{ $eq: ["$has_error", false] }, { $not: [estEnAttente] }] }, 1, 0] },
  },
  pending: {
    $sum: { $cond: [estEnAttente, 1, 0] },
  },
  non_conserves: {
    $sum: { $cond: [{ $and: [{ $eq: ["$has_error", true] }, refuseSeulementHorsConservation] }, 1, 0] },
  },
};

const jourDeTransmission = {
  $dateToString: {
    format: "%Y-%m-%d",
    date: { $ifNull: ["$processed_at", "$created_at"] },
  },
};

export const getTransmissionRelatedToOrganismeByDate = async (organismeId: ObjectId): Promise<TransmissionStat[]> => {
  return await effectifsQueueDb()
    .aggregate<TransmissionStat>([
      {
        $match: {
          $or: [{ source_organisme_id: organismeId.toString() }, { organisme_id: organismeId }],
        },
      },
      {
        $group: {
          _id: {
            date: jourDeTransmission,
            source_organisme_id: "$source_organisme_id",
            organisme_id: "$organisme_id",
          },
          ...groupPipeline,
        },
      },
      {
        $addFields: {
          source_organisme_id: {
            $toObjectId: "$_id.source_organisme_id",
          },
        },
      },
      {
        $lookup: {
          from: "organismes",
          localField: "source_organisme_id",
          foreignField: "_id",
          as: "source_organisme",
        },
      },
      {
        $lookup: {
          from: "organismes",
          localField: "_id.organisme_id",
          foreignField: "_id",
          as: "organisme",
        },
      },
      {
        $project: {
          _id: 0,
          date: "$_id.date",
          source_organisme: {
            $first: "$source_organisme",
          },
          organisme: {
            $first: "$organisme",
          },
          total: 1,
          error: 1,
          success: 1,
          pending: 1,
          non_conserves: 1,
        },
      },
      {
        $project: {
          date: 1,
          source_organisme: {
            uai: "$source_organisme.uai",
            siret: "$source_organisme.siret",
            nom: "$source_organisme.nom",
          },
          organisme: {
            uai: "$organisme.uai",
            siret: "$organisme.siret",
            nom: "$organisme.nom",
          },
          total: 1,
          error: 1,
          success: 1,
          pending: 1,
          non_conserves: 1,
        },
      },
      {
        $sort: {
          date: -1,
        },
      },
    ])
    .toArray();
};

export const getTransmissionStatusByOrganismeGroupedByDate = async (
  organismeId: string,
  page: number = 1,
  limit: number = 20
) => {
  const transmissions = await effectifsQueueDb()
    .aggregate([
      {
        $match: {
          source_organisme_id: organismeId,
        },
      },
      {
        $group: {
          _id: jourDeTransmission,
          ...groupPipeline,
        },
      },
      {
        $sort: {
          _id: -1,
        },
      },
      {
        $project: {
          _id: 0,
          day: "$_id",
          success: "$success",
          error: "$error",
          pending: "$pending",
          non_conserves: "$non_conserves",
          total: "$total",
        },
      },
      {
        $facet: {
          pagination: [{ $count: "total" }, { $addFields: { page, limit } }],
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        },
      },
      { $unwind: { path: "$pagination" } },
    ])
    .next();

  if (!transmissions) {
    return {
      pagination: {
        page,
        limit,
        lastPage: page,
        total: 0,
      },
      data: [],
    };
  }
  if (transmissions?.pagination) {
    transmissions.pagination.lastPage = Math.ceil(transmissions.pagination.total / limit);
  }
  return transmissions;
};

export const getErrorsTransmissionStatusDetailsForAGivenDay = async (
  organismeId: string,
  day: string | Date,
  page: number = 1,
  limit: number = 20
) => {
  const selectedDay = new Date(day);
  const start = startOfDay(selectedDay);
  const end = endOfDay(selectedDay);

  const aggregateUnknownOrganisme = await effectifsQueueDb()
    .aggregate([
      {
        $match: {
          source_organisme_id: organismeId,
          processed_at: {
            $gte: start,
            $lte: end,
          },
          $expr: { $not: [refuseSeulementHorsConservation] },
          $or: [
            { validation_errors: { $exists: true } },
            {
              error: {
                $exists: true,
                $ne: "",
                $type: "string",
              },
            },
          ],
        },
      },
      {
        $facet: {
          numberErrors: [
            {
              $group: {
                _id: null,
                validationErrors: {
                  $sum: {
                    $cond: [
                      { $and: [{ $isArray: "$validation_errors" }, { $gt: [{ $size: "$validation_errors" }, 0] }] },
                      { $size: "$validation_errors" },
                      0,
                    ],
                  },
                },
                otherErrors: {
                  $sum: {
                    $cond: [
                      {
                        $and: [{ $type: "$error" }, { $eq: [{ $type: "$error" }, "string"] }, { $ne: ["$error", ""] }],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
            {
              $project: {
                total: { $add: ["$validationErrors", "$otherErrors"] },
                _id: 0,
              },
            },
          ],
          lieu: [
            {
              $match: {
                validation_errors: {
                  $elemMatch: {
                    message: "organisme non trouvé",
                  },
                },
              },
            },
            {
              $group: {
                _id: {
                  uai: "$etablissement_lieu_de_formation_uai",
                  siret: "$etablissement_lieu_de_formation_siret",
                },
                effectifCount: {
                  $sum: 1,
                },
              },
            },
            {
              $project: {
                uai: "$_id.uai",
                siret: "$_id.siret",
                effectifCount: "$effectifCount",
                numberErrors: "$numberErrors",
                _id: 0,
              },
            },
          ],
          formateur: [
            {
              $match: {
                validation_errors: {
                  $elemMatch: {
                    message: "organisme formateur non trouvé",
                  },
                },
              },
            },
            {
              $group: {
                _id: {
                  uai: "$etablissement_formateur_uai",
                  siret: "$etablissement_formateur_siret",
                },
                effectifCount: {
                  $sum: 1,
                },
              },
            },
            {
              $project: {
                uai: "$_id.uai",
                siret: "$_id.siret",
                effectifCount: "$effectifCount",
                numberErrors: "$numberErrors",
                _id: 0,
              },
            },
          ],
          responsable: [
            {
              $match: {
                validation_errors: {
                  $elemMatch: {
                    message: "organisme responsable non trouvé",
                  },
                },
              },
            },
            {
              $group: {
                _id: {
                  uai: "$etablissement_responsable_uai",
                  siret: "$etablissement_responsable_siret",
                },
                effectifCount: {
                  $sum: 1,
                },
              },
            },
            {
              $project: {
                uai: "$_id.uai",
                siret: "$_id.siret",
                effectifCount: "$effectifCount",
                numberErrors: "$numberErrors",
                _id: 0,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          numberErrors: {
            $arrayElemAt: ["$numberErrors", 0],
          },
        },
      },
    ])
    .next();

  const transmissionsDetails = await effectifsQueueDb()
    .aggregate([
      {
        $match: {
          source_organisme_id: organismeId,
          processed_at: {
            $gte: start,
            $lte: end,
          },
          $expr: { $not: [refuseSeulementHorsConservation] },
          $or: [
            { validation_errors: { $exists: true } },
            {
              error: {
                $exists: true,
                $ne: "",
                $type: "string",
              },
            },
          ],
        },
      },
      {
        $sort: {
          processed_at: 1,
        },
      },
      {
        $facet: {
          pagination: [{ $count: "total" }, { $addFields: { page, limit } }],
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        },
      },
      { $unwind: { path: "$pagination" } },
    ])
    .next();

  if (!transmissionsDetails) {
    return {
      summary: {},
      pagination: {
        page,
        limit,
        lastPage: page,
        total: 0,
      },
      data: [],
    };
  }

  if (transmissionsDetails?.pagination) {
    transmissionsDetails.pagination.lastPage = Math.ceil(transmissionsDetails.pagination.total / limit);
  }
  return {
    summary: aggregateUnknownOrganisme,
    ...transmissionsDetails,
  };
};

export const getSuccessfulTransmissionStatusDetailsForAGivenDay = async (
  organismeId: string,
  day: string | Date,
  page: number = 1,
  limit: number = 20
) => {
  const selectedDay = new Date(day);
  const start = startOfDay(selectedDay);
  const end = endOfDay(selectedDay);

  const effectifCounts = await effectifsQueueDb()
    .aggregate([
      {
        $match: {
          source_organisme_id: organismeId,
          processed_at: {
            $gte: start,
            $lte: end,
          },
          effectif_id: {
            $exists: true,
          },
        },
      },
      {
        $count: "totalEffectifs",
      },
    ])
    .next();

  const transmissionsDetails = await effectifsQueueDb()
    .aggregate([
      {
        $match: {
          source_organisme_id: organismeId,
          processed_at: {
            $gte: start,
            $lte: end,
          },
          effectif_id: {
            $exists: true,
          },
        },
      },
      {
        $sort: {
          processed_at: 1,
        },
      },
      {
        $facet: {
          pagination: [{ $count: "total" }, { $addFields: { page, limit } }],
          data: [
            {
              $skip: (page - 1) * limit,
            },
            {
              $limit: limit,
            },
            {
              $lookup: {
                from: "organismes",
                localField: "organisme_id",
                foreignField: "_id",
                as: "organisme",
                pipeline: [{ $project: { uai: 1, nom: 1, siret: 1 } }],
              },
            },
            {
              $unwind: { path: "$organisme", preserveNullAndEmptyArrays: true },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$pagination",
        },
      },
    ])
    .next();

  if (!transmissionsDetails) {
    return {
      totalEffectifs: 0,
      pagination: {
        page,
        limit,
        lastPage: page,
        total: 0,
      },
      data: [],
    };
  }

  if (transmissionsDetails?.pagination) {
    transmissionsDetails.pagination.lastPage = Math.ceil(transmissionsDetails.pagination.total / limit);
  }
  return { ...transmissionsDetails, ...effectifCounts };
};

export const getAllTransmissionStatusGroupedByDate = async (page: number = 1, limit: number = 20) => {
  const aggr = [
    {
      $group: {
        _id: "$current_day",
        success: { $sum: "$success_count" },
        error: { $sum: "$error_count" },
        total: { $sum: { $add: ["$success_count", "$error_count"] } },
      },
    },
    {
      $sort: {
        _id: -1,
      },
    },
    {
      $project: {
        _id: 0,
        day: "$_id",
        success: "$success",
        error: "$error",
        total: "$total",
      },
    },
    {
      $facet: {
        pagination: [{ $count: "total" }, { $addFields: { page, limit } }],
        data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      },
    },
    { $unwind: { path: "$pagination" } },
  ];

  const transmissions = await transmissionDailyReportDb().aggregate(aggr).next();

  if (!transmissions) {
    return {
      pagination: {
        page,
        limit,
        lastPage: page,
        total: 0,
      },
      data: [],
    };
  }
  if (transmissions?.pagination) {
    transmissions.pagination.lastPage = Math.ceil(transmissions.pagination.total / limit);
  }
  return transmissions;
};

export const getAllErrorsTransmissionStatusGroupedByOrganismeForAGivenDay = async (selectedDay: Date) => {
  const start = startOfDay(selectedDay);
  const end = endOfDay(selectedDay);

  const transmissionsDetails = (await effectifsQueueDb()
    .aggregate([
      {
        $match: {
          processed_at: {
            $gte: start,
            $lte: end,
          },
        },
      },
      {
        $group: {
          _id: "$source_organisme_id",
          ...groupPipeline,
        },
      },
      {
        $addFields: {
          source_organisme_id: {
            $toObjectId: "$_id",
          },
        },
      },
      {
        $project: {
          _id: 0,
          organisme_id: "$source_organisme_id",
          success: "$success",
          error: "$error",
          non_conserves: "$non_conserves",
          total: "$total",
        },
      },
    ])
    .toArray()) as Array<{
    organisme_id: ObjectId;
    success: number;
    error: number;
    non_conserves: number;
    total: number;
  }>;

  if (!transmissionsDetails) {
    return [];
  }
  return transmissionsDetails;
};

export const getPaginatedErrorsTransmissionStatusGroupedByOrganismeForAGivenDay = async (
  selectedDay: string,
  page: number = 1,
  limit: number = 20
) => {
  const aggr = [
    {
      $match: {
        current_day: selectedDay,
      },
    },
    {
      $sort: {
        current_day: -1,
      },
    },
    {
      $lookup: {
        from: "organismes",
        localField: "organisme_id",
        foreignField: "_id",
        as: "source_organisme",
      },
    },
    {
      $unwind: "$source_organisme",
    },
    {
      $project: {
        _id: 0,
        day: "$current_day",
        success: "$success_count",
        error: "$error_count",
        non_conserves: { $ifNull: ["$non_conserves_count", 0] },
        organisme: {
          id: "$organisme_id",
          uai: "$source_organisme.uai",
          siret: "$source_organisme.siret",
          nom: "$source_organisme.nom",
        },
        total: {
          $add: ["$success_count", "$error_count", { $ifNull: ["$non_conserves_count", 0] }],
        },
      },
    },
    {
      $facet: {
        pagination: [{ $count: "total" }, { $addFields: { page, limit } }],
        data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      },
    },
    { $unwind: { path: "$pagination" } },
  ];

  const transmissionsDailyReport = await transmissionDailyReportDb().aggregate(aggr).next();

  if (!transmissionsDailyReport) {
    return [];
  }
  return transmissionsDailyReport;
};
